(function () {
  let storeModuleRole = "owner";

  document.addEventListener("DOMContentLoaded", async function () {
    const managerMount = document.querySelector("[data-manager-store-module]");
    const ownerMount = document.querySelector("[data-owner-store-module]");
    const mount = managerMount || ownerMount;
    storeModuleRole = managerMount ? "manager" : "owner";
    const page = document.querySelector(storeModuleRole === "manager" ? ".manager-page" : ".owner-page") || document.querySelector(".owner-page");
    if (!page || !mount) return;

    injectStyles();

    const mode = mount.dataset.managerStoreModule || mount.dataset.ownerStoreModule;
    if (mode === "info") renderBusinessInformation(page, await loadBusinessInformation());
    if (mode === "tax") {
      let settings;
      let settingsLoadError = null;
      try {
        settings = await loadSettings("tax-info", TAX_INFO_KEY);
      } catch (error) {
        settings = defaults(TAX_INFO_KEY);
        settingsLoadError = error;
      }
      renderTaxInformation(page, settings, await loadBusinessInformation(), settingsLoadError);
    }
    if (mode === "branches") renderBranchManagement(page);
    if (mode === "loyalty") renderLoyaltySettings(page, await loadSettings("loyalty-settings", LOYALTY_SETTINGS_KEY));
    if (mode === "settings") renderSettings(page, await loadSettings("settings", SETTINGS_KEY));
  });

  const BUSINESS_INFO_KEY = "sakamoto.owner.businessInfo";
  const LEGACY_STORE_INFO_KEY = "sakamoto.owner.storeInfo";
  const TAX_INFO_KEY = "sakamoto.owner.taxInfo";
  const SETTINGS_KEY = "sakamoto.owner.storeSettings";
  const LOYALTY_SETTINGS_KEY = "sakamoto.owner.loyaltySettings";
  const RECEIPT_RETENTION_MONTHS = ["3", "4", "5", "6"];
  const DEFAULT_RECEIPT_RETENTION_MONTHS = "6";
  const NOTIFICATION_MODULES = [
    ["inventory", "Inventory activity"],
    ["purchaseOrders", "Purchase orders"],
    ["transfers", "Transfers"],
    ["sales", "Sales activity"],
    ["loyalty", "Loyalty activity"],
    ["system", "System alerts"]
  ];
  const DEFAULT_NOTIFICATION_MODULES = NOTIFICATION_MODULES.reduce(function (result, module) {
    result[module[0]] = true;
    return result;
  }, {});
  const DEFAULT_USER_NOTIFICATION_MODULES = NOTIFICATION_MODULES.reduce(function (result, module) {
    result[module[0]] = false;
    return result;
  }, {});
  const BUSINESS_PROFILE_FIELDS = [
    "businessName",
    "logo",
    "businessEmailAddress",
    "businessContactNumber",
    "mainOfficeAddress",
    "businessDescription",
    "businessRules"
  ];

  function isManagerBranchModule() {
    return storeModuleRole === "manager";
  }

  function defaults(key) {
    if (key === BUSINESS_INFO_KEY) {
      return {
        businessName: "Sakamoto Convenience Store",
        logo: "",
        businessEmailAddress: "",
        businessContactNumber: "",
        mainOfficeAddress: "",
        businessDescription: "",
        businessRules: ""
      };
    }
    if (key === TAX_INFO_KEY) {
      return {
        taxType: "VAT",
        taxRate: "12",
        tinNumber: "",
        vatRegistrationNumber: "",
        taxStatus: "Registered"
      };
    }
    if (key === SETTINGS_KEY) {
      return {
        receiptHeader: true,
        receiptLogo: true,
        receiptFooter: "Thank you for shopping with Sakamoto.",
        compactTables: false,
        lowStockAlerts: true,
        emailNotifications: true,
        notificationModules: Object.assign({}, DEFAULT_NOTIFICATION_MODULES),
        requireManagerOverride: true,
        requireManagerOverrideVoids: true,
        requireManagerOverrideRefunds: true,
        requireManagerOverrideDiscounts: true,
        sessionTimeout: "30",
        nearExpiryAlertMonths: "3",
        receiptRetentionMonths: DEFAULT_RECEIPT_RETENTION_MONTHS
      };
    }
    if (key === LOYALTY_SETTINGS_KEY) {
      return {
        loyaltyEnabled: true,
        earningEnabled: true,
        redemptionEnabled: true,
        amountPerPoint: "50",
        pointsPerAmount: "1",
        minimumPurchase: "0",
        expirationMode: "none",
        customExpirationDays: ""
      };
    }
    return {};
  }

  function loadJson(key) {
    try {
      return Object.assign(defaults(key), JSON.parse(localStorage.getItem(key) || "{}"));
    } catch (_) {
      return defaults(key);
    }
  }

  function saveJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function storedJson(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || "{}");
    } catch (_) {
      return {};
    }
  }

  async function loadSettings(section, key) {
    const fallback = key === TAX_INFO_KEY ? defaults(key) : loadJson(key);
    if (!window.SakamotoApi || !window.SakamotoApi.getStoreConfiguration) {
      if (key === TAX_INFO_KEY) throw new Error("Branch configuration service is unavailable.");
      return fallback;
    }
    try {
      const result = await window.SakamotoApi.getStoreConfiguration(section);
      const settings = Object.assign(defaults(key), result.settings || {});
      saveJson(key, settings);
      return settings;
    } catch (error) {
      if (key === TAX_INFO_KEY) throw error;
      return fallback;
    }
  }

  async function saveSettings(section, key, value, validateSavedSettings) {
    if (!window.SakamotoApi || !window.SakamotoApi.saveStoreConfiguration) {
      throw new Error("Branch configuration service is unavailable.");
    }
    const result = await window.SakamotoApi.saveStoreConfiguration(section, value);
    if (validateSavedSettings && (!result || !result.settings || typeof result.settings !== "object" || Array.isArray(result.settings))) {
      throw new Error("The server did not confirm the saved branch settings.");
    }
    const saved = result && result.settings && typeof result.settings === "object"
      ? result.settings
      : value;
    if (validateSavedSettings && !validateSavedSettings(saved)) {
      throw new Error("The server did not confirm the saved branch settings.");
    }
    saveJson(key, saved);
    return saved;
  }

  async function loadBusinessInformation() {
    const legacy = storedJson(LEGACY_STORE_INFO_KEY);
    const fallback = Object.assign(defaults(BUSINESS_INFO_KEY), {
      businessName: legacy.businessName || "",
      logo: legacy.logo || "",
      businessEmailAddress: legacy.businessEmailAddress || legacy.emailAddress || "",
      businessContactNumber: legacy.businessContactNumber || legacy.contactNumber || "",
      mainOfficeAddress: legacy.mainOfficeAddress || legacy.businessAddress || "",
      businessDescription: legacy.businessDescription || "",
      businessRules: legacy.businessRules || ""
    }, storedJson(BUSINESS_INFO_KEY));
    if (!window.SakamotoApi || !window.SakamotoApi.getStoreConfiguration) return fallback;
    try {
      const result = await window.SakamotoApi.getStoreConfiguration("business-info");
      const settings = Object.assign(defaults(BUSINESS_INFO_KEY), result.settings || {});
      saveJson(BUSINESS_INFO_KEY, settings);
      return settings;
    } catch (_) {
      return fallback;
    }
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }

  function pageShell(title, subtitle, content) {
    return `
      <section class="store-admin-page" aria-label="${escapeHtml(title)}">
        <div class="page-toolbar">
          <div class="page-title">
            <h1>${escapeHtml(title)}</h1>
            <span>${escapeHtml(subtitle)}</span>
          </div>
        </div>
        ${content}
      </section>
    `;
  }

  function toast(page, text) {
    const notice = page.querySelector("[data-store-notice]");
    if (!notice) return;
    notice.textContent = text;
    notice.hidden = false;
    window.clearTimeout(notice._timer);
    notice._timer = window.setTimeout(function () {
      notice.hidden = true;
    }, 2200);
  }

  function branchSelectorToolbar(selectId) {
    return `
      <div class="report-toolbar tax-store-toolbar" data-branch-selector-toolbar aria-label="Branch filter">
        ${branchSelectorFilterRow(selectId)}
      </div>
    `;
  }

  function branchSelectorFilterRow(selectId) {
    return `
      <div class="filter-row" aria-label="Branch filter">
        <label class="filter-control" for="${escapeHtml(selectId)}">
          <svg viewBox="0 0 24 24"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path></svg>
          <select class="filter-select" id="${escapeHtml(selectId)}" data-store-filter data-page-managed-store-filter="true" aria-label="Branch filter" data-menu-skip-selected="true">
            <option value="">Loading branches...</option>
          </select>
        </label>
      </div>
    `;
  }

  function businessInformationToolbar() {
    return `
      <div class="store-info-top-filters" data-branch-selector-toolbar aria-label="Business information toolbar">
        ${isManagerBranchModule() ? branchSelectorFilterRow("business-store-filter") : ""}
      </div>
    `;
  }

  function branchManagementToolbar(managerMode) {
    return `
      <div class="branch-top-filters" aria-label="Branch management toolbar">
      </div>
    `;
  }

  function branchManagementHeaderActions(managerMode) {
    return `
      <div class="table-header-actions branch-header-actions">
        ${managerMode ? "" : '<button class="primary-button" type="button" data-add-branch>Add Branch</button>'}
        <label class="search-field" for="branch-search">
          <svg viewBox="0 0 24 24"><path d="m21 21-4.3-4.3"></path><path d="M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z"></path></svg>
          <input id="branch-search" type="search" placeholder="Search branches">
        </label>
      </div>
    `;
  }

  function loyaltySettingsToolbar() {
    return `
      <div class="loyalty-top-filters" aria-label="Loyalty settings toolbar"></div>
    `;
  }

  function storeSettingsToolbar() {
    return `
      <div class="settings-top-filters" data-branch-selector-toolbar aria-label="Branch settings toolbar">
        ${isManagerBranchModule() ? branchSelectorFilterRow("settings-store-filter") : ""}
      </div>
    `;
  }

  function taxInformationToolbar() {
    return `
      <div class="tax-top-filters tax-store-toolbar" data-branch-selector-toolbar aria-label="Tax information filters">
        ${branchSelectorFilterRow("store-filter")}
      </div>
    `;
  }

  async function populateBranchSelector(page, select, storageKey, options) {
    if (!select) return [];
    let branches = [];
    try {
      const result = window.SakamotoApi && window.SakamotoApi.getStores
        ? await window.SakamotoApi.getStores()
        : { branches: [] };
      branches = uniqueStoresById(result.stores || []);
      let selectedValue = select.value;
      try {
        selectedValue = selectedValue || window.localStorage.getItem(storageKey) || "";
      } catch (_) {}
      select.innerHTML = branches.length ? branches.map(function (branch) {
        return '<option value="' + escapeHtml(branch.id) + '">' + escapeHtml(branch.name) + "</option>";
      }).join("") : '<option value="">No branches available</option>';
      if (Array.from(select.options).some(function (option) { return option.value === selectedValue; })) {
        select.value = selectedValue;
      } else if (branches.length) {
        select.value = String(branches[0].id);
      }
      select.disabled = !branches.length;
    } catch (error) {
      select.innerHTML = '<option value="">Branches unavailable</option>';
      select.disabled = true;
    }
    syncManagerSingleBranchSelector(select, branches, options);
    refreshTaxBranchSelector(page);
    return branches;
  }

  function syncManagerSingleBranchSelector(select, branches, options) {
    const hideSingle = options && options.hideSingleManager;
    const toolbar = select && (select.closest("[data-branch-selector-toolbar]") || select.closest(".tax-store-toolbar"));
    if (!toolbar || !hideSingle || !isManagerBranchModule()) return;
    if (toolbar.classList.contains("store-info-top-filters") || toolbar.classList.contains("settings-top-filters") || toolbar.classList.contains("tax-top-filters")) {
      const filterRow = toolbar.querySelector(".filter-row");
      if (filterRow) filterRow.hidden = (branches || []).length <= 1;
      return;
    }
    toolbar.hidden = (branches || []).length <= 1;
  }

  function normalizeBusinessSettings(settings) {
    const source = settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
    const next = Object.assign({}, source);
    BUSINESS_PROFILE_FIELDS.forEach(function (field) {
      next[field] = String(source[field] ?? defaults(BUSINESS_INFO_KEY)[field] ?? "").trim();
    });
    next.branchProfiles = normalizeBusinessProfiles(source.branchProfiles || source.storeProfiles);
    return next;
  }

  function normalizeBusinessProfiles(profiles) {
    if (!profiles || typeof profiles !== "object" || Array.isArray(profiles)) return {};
    return Object.keys(profiles).reduce(function (result, key) {
      const storeId = String(key || "").trim();
      if (!storeId) return result;
      result[storeId] = businessProfileFields(profiles[key]);
      return result;
    }, {});
  }

  function businessProfileFields(profile, fallback) {
    const source = profile && typeof profile === "object" && !Array.isArray(profile) ? profile : {};
    const base = Object.assign({}, defaults(BUSINESS_INFO_KEY), fallback || {});
    return BUSINESS_PROFILE_FIELDS.reduce(function (result, field) {
      result[field] = String(source[field] ?? base[field] ?? "").trim();
      return result;
    }, {});
  }

  function businessProfileForBranch(settings, storeId, branch) {
    const normalized = normalizeBusinessSettings(settings);
    const key = String(storeId || "").trim();
    const storeFallback = Object.assign({}, businessProfileFields(normalized), {
      mainOfficeAddress: normalized.mainOfficeAddress || storeAddress(branch)
    });
    return businessProfileFields(key && normalized.branchProfiles && normalized.branchProfiles[key] || {}, storeFallback);
  }

  function setBusinessProfileForBranch(settings, storeId, profile) {
    const key = String(storeId || "").trim();
    const next = normalizeBusinessSettings(settings);
    if (!key) return Object.assign(next, businessProfileFields(profile));
    next.branchProfiles = Object.assign({}, next.branchProfiles, { [key]: businessProfileFields(profile) });
    return next;
  }

  function applyBusinessProfileToForm(form, preview, profile) {
    const next = businessProfileFields(profile);
    form.elements.businessName.value = next.businessName;
    form.elements.businessEmailAddress.value = next.businessEmailAddress;
    form.elements.businessContactNumber.value = next.businessContactNumber;
    form.elements.mainOfficeAddress.value = next.mainOfficeAddress;
    form.elements.businessDescription.value = next.businessDescription;
    form.elements.businessRules.value = next.businessRules;
    if (preview) {
      preview.innerHTML = next.logo ? '<img src="' + escapeHtml(next.logo) + '" alt="Business logo preview">' : '<span>No business logo</span>';
    }
    return next.logo;
  }

  function businessProfileFromForm(form, logoData) {
    return {
      businessName: form.elements.businessName.value.trim(),
      logo: logoData,
      businessEmailAddress: form.elements.businessEmailAddress.value.trim(),
      businessContactNumber: form.elements.businessContactNumber.value.trim(),
      mainOfficeAddress: form.elements.mainOfficeAddress.value.trim(),
      businessDescription: form.elements.businessDescription.value.trim(),
      businessRules: form.elements.businessRules.value.trim()
    };
  }

  function settingsProfileFields(profile, fallback) {
    const source = profile && typeof profile === "object" && !Array.isArray(profile) ? profile : {};
    const base = Object.assign({}, defaults(SETTINGS_KEY), fallback || {});
    const legacyOverride = source.requireManagerOverride === undefined ? null : Boolean(source.requireManagerOverride);
    function securityFlag(field) {
      if (source[field] !== undefined) return Boolean(source[field]);
      if (legacyOverride !== null) return legacyOverride;
      return Boolean(base[field]);
    }
    const requireManagerOverrideVoids = true;
    const requireManagerOverrideRefunds = securityFlag("requireManagerOverrideRefunds");
    const requireManagerOverrideDiscounts = securityFlag("requireManagerOverrideDiscounts");
    const nearExpiryAlertMonths = String(source.nearExpiryAlertMonths ?? base.nearExpiryAlertMonths ?? "3");
    const receiptRetentionMonths = String(source.receiptRetentionMonths ?? base.receiptRetentionMonths ?? DEFAULT_RECEIPT_RETENTION_MONTHS);
    return {
      receiptHeader: source.receiptHeader === undefined ? Boolean(base.receiptHeader) : Boolean(source.receiptHeader),
      receiptLogo: source.receiptLogo === undefined ? Boolean(base.receiptLogo) : Boolean(source.receiptLogo),
      receiptFooter: String(source.receiptFooter ?? base.receiptFooter ?? ""),
      compactTables: source.compactTables === undefined ? Boolean(base.compactTables) : Boolean(source.compactTables),
      lowStockAlerts: source.lowStockAlerts === undefined ? Boolean(base.lowStockAlerts) : Boolean(source.lowStockAlerts),
      emailNotifications: source.emailNotifications === undefined ? Boolean(base.emailNotifications) : Boolean(source.emailNotifications),
      notificationModules: notificationModuleFields(source.notificationModules || source.notification_modules, base.notificationModules),
      requireManagerOverride: source.requireManagerOverride === undefined
        ? requireManagerOverrideVoids || requireManagerOverrideRefunds || requireManagerOverrideDiscounts
        : Boolean(source.requireManagerOverride),
      requireManagerOverrideVoids,
      requireManagerOverrideRefunds,
      requireManagerOverrideDiscounts,
      sessionTimeout: String(source.sessionTimeout ?? base.sessionTimeout ?? ""),
      nearExpiryAlertMonths: ["3", "4", "5", "6"].includes(nearExpiryAlertMonths) ? nearExpiryAlertMonths : "3",
      receiptRetentionMonths: RECEIPT_RETENTION_MONTHS.includes(receiptRetentionMonths)
        ? receiptRetentionMonths
        : DEFAULT_RECEIPT_RETENTION_MONTHS
    };
  }

  function notificationModuleFields(value, fallback) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const base = Object.assign({}, DEFAULT_NOTIFICATION_MODULES, fallback || {});
    NOTIFICATION_MODULES.forEach(function (module) {
      const key = module[0];
      if (source[key] !== undefined) base[key] = Boolean(source[key]);
    });
    if (source.purchase_orders !== undefined) base.purchaseOrders = Boolean(source.purchase_orders);
    return base;
  }

  function normalizeBranchSettings(settings) {
    const source = settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
    const next = Object.assign({}, source, settingsProfileFields(source));
    next.branchSettings = normalizeSettingsProfiles(source.branchSettings || source.storeSettings);
    return next;
  }

  function normalizeSettingsProfiles(profiles) {
    if (!profiles || typeof profiles !== "object" || Array.isArray(profiles)) return {};
    return Object.keys(profiles).reduce(function (result, key) {
      const storeId = String(key || "").trim();
      if (!storeId) return result;
      const profile = settingsProfileFields(profiles[key]);
      delete profile.receiptRetentionMonths;
      result[storeId] = profile;
      return result;
    }, {});
  }

  function settingsProfileForBranch(settings, storeId) {
    const normalized = normalizeBranchSettings(settings);
    const key = String(storeId || "").trim();
    return settingsProfileFields(key && normalized.branchSettings && normalized.branchSettings[key] || {}, settingsProfileFields(normalized));
  }

  function setSettingsProfileForBranch(settings, storeId, profile) {
    const key = String(storeId || "").trim();
    const next = normalizeBranchSettings(settings);
    if (!key) return Object.assign(next, settingsProfileFields(profile));
    const branchProfile = settingsProfileFields(profile);
    delete branchProfile.receiptRetentionMonths;
    next.branchSettings = Object.assign({}, next.branchSettings, { [key]: branchProfile });
    return next;
  }

  function applySettingsProfileToForm(form, profile) {
    const next = settingsProfileFields(profile);
    if (form.elements.receiptHeader) form.elements.receiptHeader.checked = next.receiptHeader;
    if (form.elements.receiptLogo) form.elements.receiptLogo.checked = next.receiptLogo;
    if (form.elements.receiptFooter) form.elements.receiptFooter.value = next.receiptFooter;
    form.elements.requireManagerOverrideVoids.checked = next.requireManagerOverrideVoids;
    form.elements.requireManagerOverrideRefunds.checked = next.requireManagerOverrideRefunds;
    form.elements.requireManagerOverrideDiscounts.checked = next.requireManagerOverrideDiscounts;
    form.elements.sessionTimeout.value = next.sessionTimeout;
    if (form.elements.nearExpiryAlertMonths) form.elements.nearExpiryAlertMonths.value = next.nearExpiryAlertMonths;
    if (form.elements.receiptRetentionMonths) form.elements.receiptRetentionMonths.value = next.receiptRetentionMonths;
  }

function settingsProfileFromForm(form, fallback) {
    const base = settingsProfileFields(fallback);
    return {
      receiptHeader: form.elements.receiptHeader ? form.elements.receiptHeader.checked : base.receiptHeader,
      receiptLogo: form.elements.receiptLogo ? form.elements.receiptLogo.checked : base.receiptLogo,
      receiptFooter: form.elements.receiptFooter ? form.elements.receiptFooter.value.trim() : base.receiptFooter,
      compactTables: base.compactTables,
      lowStockAlerts: base.lowStockAlerts,
      emailNotifications: base.emailNotifications,
      notificationModules: base.notificationModules,
      requireManagerOverride: true,
      requireManagerOverrideVoids: true,
      requireManagerOverrideRefunds: form.elements.requireManagerOverrideRefunds ? form.elements.requireManagerOverrideRefunds.checked : base.requireManagerOverrideRefunds,
      requireManagerOverrideDiscounts: form.elements.requireManagerOverrideDiscounts ? form.elements.requireManagerOverrideDiscounts.checked : base.requireManagerOverrideDiscounts,
      sessionTimeout: form.elements.sessionTimeout ? form.elements.sessionTimeout.value : base.sessionTimeout,
      nearExpiryAlertMonths: form.elements.nearExpiryAlertMonths ? form.elements.nearExpiryAlertMonths.value : base.nearExpiryAlertMonths,
      receiptRetentionMonths: form.elements.receiptRetentionMonths ? form.elements.receiptRetentionMonths.value : base.receiptRetentionMonths
    };
  }

  function normalizeLoyaltySettings(settings) {
    const source = settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
    const fallback = defaults(LOYALTY_SETTINGS_KEY);
    return {
      loyaltyEnabled: source.loyaltyEnabled === undefined ? Boolean(fallback.loyaltyEnabled) : Boolean(source.loyaltyEnabled),
      earningEnabled: source.earningEnabled === undefined ? Boolean(fallback.earningEnabled) : Boolean(source.earningEnabled),
      redemptionEnabled: source.redemptionEnabled === undefined ? Boolean(fallback.redemptionEnabled) : Boolean(source.redemptionEnabled),
      amountPerPoint: positiveDecimalText(source.amountPerPoint ?? source.amount_per_point ?? fallback.amountPerPoint, fallback.amountPerPoint),
      pointsPerAmount: positiveIntegerText(source.pointsPerAmount ?? source.points_per_amount ?? fallback.pointsPerAmount, fallback.pointsPerAmount),
      minimumPurchase: nonNegativeDecimalText(source.minimumPurchase ?? source.minimum_purchase ?? fallback.minimumPurchase),
      expirationMode: expirationModeValue(source.expirationMode ?? source.expiration_mode ?? fallback.expirationMode),
      customExpirationDays: nonNegativeIntegerText(source.customExpirationDays ?? source.custom_expiration_days ?? fallback.customExpirationDays)
    };
  }

  function positiveDecimalText(value, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) return String(fallback || "1");
    return trimNumber(number);
  }

  function nonNegativeDecimalText(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) return "0";
    return trimNumber(number);
  }

  function positiveIntegerText(value, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) return String(fallback || "1");
    return String(Math.floor(number));
  }

  function nonNegativeIntegerText(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) return "";
    return String(Math.floor(number));
  }

  function trimNumber(value) {
    return Number(value || 0).toFixed(2).replace(/\.?0+$/, "");
  }

  function expirationModeValue(value) {
    const mode = String(value || "").trim().toLowerCase();
    return ["none", "30", "90", "365"].includes(mode) ? mode : "none";
  }

  function loyaltySettingsFromForm(form) {
    return normalizeLoyaltySettings({
      loyaltyEnabled: form.elements.loyaltyEnabled.checked,
      earningEnabled: form.elements.earningEnabled.checked,
      redemptionEnabled: form.elements.redemptionEnabled.checked,
      amountPerPoint: form.elements.amountPerPoint.value,
      pointsPerAmount: form.elements.pointsPerAmount.value,
      minimumPurchase: form.elements.minimumPurchase.value,
      expirationMode: form.elements.expirationMode.value
    });
  }

  function loyaltyPreviewPoints(settings, purchaseAmount) {
    const config = normalizeLoyaltySettings(settings);
    const total = Number(purchaseAmount || 0);
    const minimum = Number(config.minimumPurchase || 0);
    const amountPerPoint = Number(config.amountPerPoint || 0);
    const pointsPerAmount = Number(config.pointsPerAmount || 1);
    if (!config.loyaltyEnabled || !config.earningEnabled || total < minimum || amountPerPoint <= 0) return 0;
    return Math.max(0, Math.floor(total / amountPerPoint) * Math.max(1, Math.floor(pointsPerAmount)));
  }

  function renderBusinessInformation(page, data) {
    let settings = normalizeBusinessSettings(Object.assign(defaults(BUSINESS_INFO_KEY), data || {}));
    let dataForForm = businessProfileFields(settings);
    page.innerHTML = pageShell("Business Information", isManagerBranchModule() ? "Manage the company profile for your assigned branch." : "Manage the company profile shared across every branch.", `
      ${businessInformationToolbar()}
      <form class="store-admin-grid business-information-grid" data-business-info-form>
        <section class="panel store-admin-card store-logo-card">
          <div class="panel-header">
            <h2>Business Logo</h2>
          </div>
          <div class="store-logo-preview" data-logo-preview>${dataForForm.logo ? '<img src="' + escapeHtml(dataForForm.logo) + '" alt="Business logo preview">' : '<span>No business logo</span>'}</div>
          <label class="field">
            <span>Upload Business Logo</span>
            <input type="file" name="logo" accept="image/*">
          </label>
        </section>
        <section class="panel store-admin-card store-form-card">
          <div class="panel-header">
            <h2>Business Information</h2>
          </div>
          <div class="form-grid">
            <label class="field full">
              <span>Business Name</span>
              <input name="businessName" required value="${escapeHtml(dataForForm.businessName)}">
            </label>
            <label class="field">
              <span>Business Email Address</span>
              <input name="businessEmailAddress" type="email" required value="${escapeHtml(dataForForm.businessEmailAddress)}">
            </label>
            <label class="field">
              <span>Business Contact Number</span>
              <input name="businessContactNumber" type="tel" inputmode="tel" autocomplete="tel" pattern="(09\d{9}|\+639\d{9})" required value="${escapeHtml(dataForForm.businessContactNumber)}">
            </label>
            <label class="field full">
              <span>Main Office Address</span>
              <input name="mainOfficeAddress" required value="${escapeHtml(dataForForm.mainOfficeAddress)}">
            </label>
            <label class="field full">
              <span>Business Description</span>
              <textarea name="businessDescription">${escapeHtml(dataForForm.businessDescription)}</textarea>
            </label>
            <label class="field full">
              <span>Business Rules</span>
              <textarea name="businessRules">${escapeHtml(dataForForm.businessRules)}</textarea>
            </label>
          </div>
          <div class="store-admin-actions">
            <span class="store-notice" data-store-notice hidden></span>
            <button class="primary-button" type="submit">Save Business Information</button>
          </div>
        </section>
      </form>
    `);

    const form = page.querySelector("[data-business-info-form]");
    const storeSelect = page.querySelector("[data-store-filter]");
    const logoInput = form.elements.logo;
    const preview = page.querySelector("[data-logo-preview]");
    let branches = [];
    let logoData = dataForForm.logo || "";

    function selectedBranchId() {
      return String(storeSelect && storeSelect.value || "").trim();
    }

    function selectedBranch() {
      const id = selectedBranchId();
      return branches.find(function (branch) { return String(branch.id) === id; }) || null;
    }

    function loadSelectedBusinessProfile() {
      if (!isManagerBranchModule()) return;
      logoData = applyBusinessProfileToForm(form, preview, businessProfileForBranch(settings, selectedBranchId(), selectedBranch()));
      refreshTaxBranchSelector(page);
    }

    if (storeSelect) {
      storeSelect.addEventListener("change", function () {
        try {
          window.localStorage.setItem(BUSINESS_INFO_KEY + ".selectedBranchId", selectedBranchId());
        } catch (_) {}
        loadSelectedBusinessProfile();
      });
      populateBranchSelector(page, storeSelect, BUSINESS_INFO_KEY + ".selectedBranchId", { hideSingleManager: true }).then(function (nextStores) {
        branches = nextStores || [];
        loadSelectedBusinessProfile();
      });
    }

    logoInput.addEventListener("change", function () {
      const file = logoInput.files && logoInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        logoData = String(reader.result || "");
        preview.innerHTML = '<img src="' + escapeHtml(logoData) + '" alt="Business logo preview">';
      };
      reader.readAsDataURL(file);
    });

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      const branchId = selectedBranchId();
      if (isManagerBranchModule() && !branchId) {
        toast(page, "Select a branch before saving business information.");
        return;
      }
      const next = businessProfileFromForm(form, logoData);
      if (!next.businessName || !next.businessEmailAddress || !next.businessContactNumber || !next.mainOfficeAddress) return;
      try {
        settings = isManagerBranchModule()
          ? setBusinessProfileForBranch(settings, branchId, next)
          : Object.assign(normalizeBusinessSettings(settings), next);
        await saveSettings("business-info", BUSINESS_INFO_KEY, settings);
        localStorage.removeItem(LEGACY_STORE_INFO_KEY);
        toast(page, "Business information saved.");
      } catch (error) {
        toast(page, error.message || "Unable to save business information.");
      }
    });

    (function () {
      var contactInput = form.elements.businessContactNumber;
      function sanitizePhone(value) {
        var result = String(value).replace(/[^\d+]/g, "");
        var hasLeadingPlus = result.charAt(0) === "+";
        result = result.replace(/\+/g, "");
        return hasLeadingPlus ? "+" + result : result;
      }
      contactInput.addEventListener("input", function () {
        contactInput.value = sanitizePhone(contactInput.value);
      });
    })();
  }

  function renderTaxInformation(page, data, businessInfo, settingsLoadError) {
    let settings = normalizeTaxSettings(data);
    const businessSettings = normalizeBusinessSettings(businessInfo);
    const businessDefaults = businessInformationDefaults(businessSettings);
    page.innerHTML = pageShell("Receipt & Tax Settings", "Configure branch tax registration and printed receipt details.", `
      ${taxInformationToolbar()}
      <form class="tax-receipt-setup-layout" data-tax-receipt-form>
        <div class="tax-receipt-config-stack">
          <section class="panel store-admin-card tax-configuration-card">
            <div class="panel-header">
              <h2>Tax Configuration</h2>
            </div>
            <div class="form-grid tax-config-grid">
              <label class="field">
                <span>Tax Type</span>
                <select name="taxType" required>
                  ${taxTypeOptions(settings.taxType)}
                </select>
              </label>
              <label class="field">
                <span>Tax Rate (%)</span>
                <input name="taxRate" type="number" min="0" max="100" step="0.01" required placeholder="Enter tax rate (%)" value="${escapeHtml(settings.taxRate)}">
              </label>
              <label class="field">
                <span>TIN Number</span>
                <input name="tinNumber" required placeholder="123-456-789-000" value="${escapeHtml(settings.tinNumber)}">
              </label>
              <label class="field">
                <span>VAT Registration Number</span>
                <input name="vatRegistrationNumber" placeholder="VRN-123-456-789-000" value="${escapeHtml(settings.vatRegistrationNumber)}">
              </label>
              <label class="field full">
                <span>Tax Status</span>
                <select name="taxStatus" required>
                  ${["Registered", "Pending", "Inactive", "Exempt"].map(function (status) {
                    return '<option' + (settings.taxStatus === status ? " selected" : "") + ">" + escapeHtml(status) + "</option>";
                  }).join("")}
                </select>
              </label>
            </div>
          </section>

          <section class="panel store-admin-card receipt-setup-card">
            <div class="panel-header">
              <h2>Receipt Setup</h2>
            </div>
            <div class="receipt-setup-stack">
              <div class="receipt-config-section">
                <h3>Business Information</h3>
                <div class="form-grid receipt-config-grid">
                  <label class="field">
                    <span>Branch Name</span>
                    <input name="storeName" placeholder="Sakamoto Main Branch">
                  </label>
                  <label class="field">
                    <span>Business Name</span>
                    <input name="businessName" placeholder="Sakamoto Convenience Store">
                  </label>
                  <label class="field full">
                    <span>Address</span>
                    <textarea name="address" placeholder="Street, city, province"></textarea>
                  </label>
                  <input name="contactNumber" type="hidden">
                  <input name="emailAddress" type="hidden">
                  <label class="field website-field full">
                    <span class="website-label-row"><span>Website</span><span class="website-status not-configured" data-website-status>Not Configured</span></span>
                    <input name="websiteUrl" type="text" inputmode="url" placeholder="https://www.sakamoto.com" data-website-input>
                  </label>
                  <div class="receipt-qr-labels">
                    <div class="receipt-qr-label-grid">
                      <label class="field">
                        <span>QR Code Label</span>
                        <input name="qrCodeLabel" placeholder="Scan Here">
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              <div class="receipt-config-section">
                <h3>Receipt Information</h3>
                <div class="form-grid receipt-config-grid">
                  <label class="field">
                    <span>Header Text</span>
                    <input name="headerText" placeholder="Official Receipt">
                  </label>
                  <label class="field">
                    <span>Thank You Message</span>
                    <input name="thankYouMessage" placeholder="Thank you for shopping with Sakamoto">
                  </label>
                  <label class="field">
                    <span>Footer Message</span>
                    <input name="footerMessage" placeholder="Please come again.">
                  </label>
                  <label class="field">
                    <span>Return Policy Text</span>
                    <input name="returnPolicyText" placeholder="Returns accepted within 7 days with receipt.">
                  </label>
                </div>
              </div>

              <div class="receipt-config-section">
                <h3>Optional Receipt Options</h3>
                <div class="receipt-options-grid">
                  ${receiptToggle("showTinOnReceipt", "Show TIN on Receipt", true)}
                  ${receiptToggle("showVatBreakdown", "Show VAT Breakdown", true)}
                  ${receiptToggle("showCashierName", "Show Cashier Name", true)}
                  ${receiptToggle("showLoyaltyPoints", "Show Loyalty Points", false)}
                </div>
              </div>
            </div>
          </section>

          <div class="store-admin-actions tax-receipt-actions">
            <span class="store-notice tax-settings-status" data-tax-settings-status role="status" aria-live="polite"${settingsLoadError ? ' data-state="error"' : " hidden"}>${settingsLoadError ? escapeHtml("Unable to load saved settings. Sign in and reload before editing or saving receipt settings.") : ""}</span>
            <button class="primary-button" type="submit"${settingsLoadError ? " disabled" : ""}>Save Receipt & Tax Settings</button>
          </div>
        </div>

        <aside class="panel store-admin-card receipt-preview-card" aria-label="Live receipt preview">
          <div class="panel-header">
            <h2>Receipt Preview</h2>
            <label class="receipt-preview-type">
              <select data-receipt-preview-type>
                <option value="sale">Sales Receipt</option>
                <option value="refund">Refund Receipt</option>
              </select>
            </label>
          </div>
          <div class="receipt-preview-shell" data-receipt-preview aria-live="polite"></div>
        </aside>
      </form>
    `);

    const shell = page.querySelector(".store-admin-page");
    shell?.classList.add("tax-receipt-page", "report-page");
    const emptyTitleToolbar = page.querySelector(".store-admin-page > .page-toolbar");
    emptyTitleToolbar?.remove();

    const form = page.querySelector("[data-tax-receipt-form]");
    const storeSelect = page.querySelector("[data-store-filter]");
    const preview = page.querySelector("[data-receipt-preview]");
    const previewTypeSelect = page.querySelector("[data-receipt-preview-type]");
    const websiteStatus = page.querySelector("[data-website-status]");
    const saveButton = form.querySelector('[type="submit"]');
    const settingsStatus = page.querySelector("[data-tax-settings-status]");
    const websiteInput = form.elements.websiteUrl;
    let branches = [];
    let settingsLoaded = !settingsLoadError;
    let savingSettings = false;

    function selectedBranchId() {
      return String(storeSelect.value || "").trim();
    }

    function selectedBranch() {
      const id = selectedBranchId();
      return branches.find(function (branch) { return String(branch.id) === String(id); }) || null;
    }

    function loadSelectedBranchProfile() {
      const receiptBusinessInfo = isManagerBranchModule()
        ? businessProfileForBranch(businessSettings, selectedBranchId(), selectedBranch())
        : businessDefaults;
      applyTaxProfileToForm(form, taxProfileForBranch(settings, selectedBranchId()));
      applyReceiptProfileToForm(form, receiptProfileForBranch(settings, selectedBranchId(), receiptBusinessInfo, selectedBranch()));
      renderReceiptPreview();
      refreshTaxBranchSelector(page);
    }

    function renderReceiptPreview() {
      renderWebsiteStatus();
      preview.innerHTML = receiptPreviewMarkup(
        taxProfileFromForm(form),
        receiptProfileFromForm(form),
        selectedBranch(),
        previewTypeSelect.value
      );
    }

    function renderWebsiteStatus() {
      if (!websiteStatus) return;
      const status = websiteStatusForValue(form.elements.websiteUrl.value);
      websiteStatus.textContent = status.label;
      websiteStatus.className = "website-status " + status.className;
    }

    storeSelect.addEventListener("change", function () {
      try {
        window.localStorage.setItem(TAX_INFO_KEY + ".selectedBranchId", selectedBranchId());
      } catch (_) {}
      setSettingsStatus("", "");
      loadSelectedBranchProfile();
    });
    websiteInput.addEventListener("blur", function () {
      const normalized = normalizedWebsiteUrl(websiteInput.value);
      if (normalized) websiteInput.value = normalized;
      renderReceiptPreview();
    });
    previewTypeSelect.addEventListener("change", renderReceiptPreview);
    form.addEventListener("input", function () {
      markSettingsUnsaved();
      renderReceiptPreview();
    });
    form.addEventListener("change", function () {
      markSettingsUnsaved();
      renderReceiptPreview();
    });
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!settingsLoaded || savingSettings) return;
      const branchId = selectedBranchId();
      if (!branchId) {
        toast(page, "Select a branch before saving tax and receipt settings.");
        return;
      }
      const rate = Number(form.elements.taxRate.value);
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
        form.elements.taxRate.setCustomValidity("Tax rate must be from 0 to 100.");
        form.reportValidity();
        form.elements.taxRate.setCustomValidity("");
        return;
      }
      const websiteRaw = form.elements.websiteUrl.value.trim();
      const websiteUrl = normalizedWebsiteUrl(websiteRaw);
      if (websiteRaw && !websiteUrl) {
        form.elements.websiteUrl.setCustomValidity("Enter a valid website URL using http:// or https://.");
        form.reportValidity();
        form.elements.websiteUrl.setCustomValidity("");
        renderReceiptPreview();
        return;
      }
      form.elements.websiteUrl.value = websiteUrl;
      const nextTax = taxProfileFromForm(form);
      const nextReceipt = receiptProfileFromForm(form);
      savingSettings = true;
      saveButton.disabled = true;
      setSettingsStatus("Saving settings for " + (selectedBranch() && selectedBranch().name || "the selected branch") + "...", "saving");
      try {
        const expectedSettings = setReceiptProfileForBranch(
          setTaxProfileForBranch(settings, branchId, nextTax),
          branchId,
          nextReceipt
        );
        const savedSettings = await saveSettings("tax-info", TAX_INFO_KEY, expectedSettings, function (persisted) {
          const persistedSettings = normalizeTaxSettings(persisted);
          return profilesMatch(
            taxProfileForBranch(persistedSettings, branchId),
            taxProfileFields(nextTax)
          ) && profilesMatch(
            receiptProfileForBranch(persistedSettings, branchId, receiptBusinessInfoForBranch(), selectedBranch()),
            receiptProfileStorageFields(nextReceipt)
          );
        });
        settings = normalizeTaxSettings(savedSettings);
        applyTaxProfileToForm(form, taxProfileForBranch(settings, branchId));
        applyReceiptProfileToForm(form, receiptProfileForBranch(settings, branchId, receiptBusinessInfoForBranch(), selectedBranch()));
        renderReceiptPreview();
        setSettingsStatus("Saved for " + (selectedBranch() && selectedBranch().name || "the selected branch") + ". New checkout receipts for this branch will use these settings.", "success");
        toast(page, "Tax and receipt setup saved.");
      } catch (error) {
        setSettingsStatus("Save failed: " + (error.message || "Unable to save settings.") + " The preview has not been applied to checkout receipts.", "error");
        toast(page, error.message || "Unable to save tax and receipt setup.");
      } finally {
        savingSettings = false;
        saveButton.disabled = !settingsLoaded;
      }
    });

    function profilesMatch(actual, expected) {
      return Object.keys(expected).every(function (key) {
        return actual[key] === expected[key];
      });
    }
    populateTaxBranchSelector(page, storeSelect).then(async function (nextStores) {
      branches = nextStores || [];
      if (!settingsLoaded) {
        loadSelectedBranchProfile();
        return;
      }
      const ensured = ensureBranchTaxSettings(settings, branches, businessDefaults);
      settings = ensured.settings;
      if (ensured.changed) {
        try {
          await saveSettings("tax-info", TAX_INFO_KEY, settings);
        } catch (error) {
          toast(page, error.message || "Unable to initialize branch receipt settings.");
        }
      }
      loadSelectedBranchProfile();
    });
    loadSelectedBranchProfile();

    function markSettingsUnsaved() {
      if (!settingsLoaded || savingSettings) return;
      setSettingsStatus("Unsaved changes. Save Receipt & Tax Settings to apply this preview to new checkout receipts.", "unsaved");
    }

    function setSettingsStatus(message, state) {
      if (!settingsStatus) return;
      settingsStatus.textContent = message;
      settingsStatus.hidden = !message;
      if (state) settingsStatus.setAttribute("data-state", state);
      else settingsStatus.removeAttribute("data-state");
    }

    function receiptBusinessInfoForBranch() {
      return isManagerBranchModule()
        ? businessProfileForBranch(businessSettings, selectedBranchId(), selectedBranch())
        : businessDefaults;
    }
  }

  function normalizeTaxSettings(settings) {
    const source = settings && typeof settings === "object" && !Array.isArray(settings) ? settings : {};
    const normalized = Object.assign(defaults(TAX_INFO_KEY), source);
    normalized.storeProfiles = normalizeTaxProfiles(source.storeProfiles || source.branchProfiles);
    normalized.receiptProfile = source.receiptProfile || source.receiptSettings
      ? receiptProfileStorageFields(source.receiptProfile || source.receiptSettings)
      : {};
    normalized.receiptProfiles = normalizeReceiptProfiles(source.receiptProfiles || source.branchReceiptProfiles);
    return normalized;
  }

  function normalizeTaxProfiles(profiles) {
    if (!profiles || typeof profiles !== "object" || Array.isArray(profiles)) return {};
    return Object.keys(profiles).reduce(function (result, key) {
      const storeId = String(key || "").trim();
      if (!storeId) return result;
      result[storeId] = taxProfileFields(profiles[key]);
      return result;
    }, {});
  }

  function taxProfileFields(profile) {
    const source = profile && typeof profile === "object" && !Array.isArray(profile) ? profile : {};
    const fallback = defaults(TAX_INFO_KEY);
    return {
      taxType: String(source.taxType || fallback.taxType),
      taxRate: String(source.taxRate ?? fallback.taxRate),
      tinNumber: String(source.tinNumber || ""),
      vatRegistrationNumber: String(source.vatRegistrationNumber || ""),
      taxStatus: String(source.taxStatus || fallback.taxStatus)
    };
  }

  function businessInformationDefaults(info) {
    const source = info && typeof info === "object" && !Array.isArray(info) ? info : {};
    const fallback = defaults(BUSINESS_INFO_KEY);
    return {
      businessName: String(source.businessName || fallback.businessName || "Sakamoto Convenience Store"),
      address: String(source.mainOfficeAddress || source.businessAddress || source.address || ""),
      contactNumber: String(source.businessContactNumber || source.contactNumber || ""),
      emailAddress: String(source.businessEmailAddress || source.emailAddress || ""),
      websiteUrl: String(source.websiteUrl || source.businessWebsite || "")
    };
  }

  function receiptProfileDefaults(businessInfo, branch) {
    const business = businessInformationDefaults(businessInfo);
    return {
      storeName: branch && branch.name ? String(branch.name) : business.businessName,
      businessName: business.businessName,
      address: storeAddress(branch) || business.address,
      contactNumber: business.contactNumber,
      emailAddress: business.emailAddress,
      websiteUrl: business.websiteUrl,
      qrCodeLabel: "Scan Here",
      headerText: "Official Receipt",
      footerMessage: "Please come again.",
      thankYouMessage: "Thank you for shopping with Sakamoto",
      returnPolicyText: "Returns accepted within 7 days with receipt.",
      showTinOnReceipt: true,
      showVatBreakdown: true,
      showCashierName: true,
      showLoyaltyPoints: false
    };
  }

  function receiptProfileFields(profile, businessInfo, branch) {
    const source = profile && typeof profile === "object" && !Array.isArray(profile) ? profile : {};
    const fallback = receiptProfileDefaults(businessInfo, branch);
    const result = {
      storeName: String(source.storeName ?? fallback.storeName),
      businessName: String(source.businessName ?? fallback.businessName),
      address: String(source.address ?? fallback.address),
      contactNumber: String(source.contactNumber ?? fallback.contactNumber),
      emailAddress: String(source.emailAddress ?? fallback.emailAddress),
      websiteUrl: String(source.websiteUrl ?? fallback.websiteUrl),
      qrCodeLabel: String(source.qrCodeLabel ?? source.websiteQrLabel ?? source.loyaltyQrLabel ?? fallback.qrCodeLabel),
      headerText: String(source.headerText ?? fallback.headerText),
      footerMessage: String(source.footerMessage ?? fallback.footerMessage),
      thankYouMessage: String(source.thankYouMessage ?? fallback.thankYouMessage),
      returnPolicyText: String(source.returnPolicyText ?? fallback.returnPolicyText),
      showTinOnReceipt: source.showTinOnReceipt === undefined ? fallback.showTinOnReceipt : Boolean(source.showTinOnReceipt),
      showVatBreakdown: source.showVatBreakdown === undefined ? fallback.showVatBreakdown : Boolean(source.showVatBreakdown),
      showCashierName: source.showCashierName === undefined ? fallback.showCashierName : Boolean(source.showCashierName),
      showLoyaltyPoints: source.showLoyaltyPoints === undefined ? fallback.showLoyaltyPoints : Boolean(source.showLoyaltyPoints)
    };
    return result;
  }

  function receiptProfileStorageFields(profile) {
    return receiptProfileFields(profile, {}, null);
  }

  function normalizeReceiptProfiles(profiles) {
    if (!profiles || typeof profiles !== "object" || Array.isArray(profiles)) return {};
    return Object.keys(profiles).reduce(function (result, key) {
      const storeId = String(key || "").trim();
      if (!storeId) return result;
      result[storeId] = receiptProfileStorageFields(profiles[key]);
      return result;
    }, {});
  }

  function taxProfileFromForm(form) {
    return {
      taxType: form.elements.taxType.value,
      taxRate: form.elements.taxRate.value,
      tinNumber: form.elements.tinNumber.value.trim(),
      vatRegistrationNumber: form.elements.vatRegistrationNumber.value.trim(),
      taxStatus: form.elements.taxStatus.value
    };
  }

  function receiptProfileFromForm(form) {
    return {
      storeName: form.elements.storeName.value.trim(),
      businessName: form.elements.businessName.value.trim(),
      address: form.elements.address.value.trim(),
      contactNumber: form.elements.contactNumber.value.trim(),
      emailAddress: form.elements.emailAddress.value.trim(),
      websiteUrl: normalizedWebsiteUrl(form.elements.websiteUrl.value),
      qrCodeLabel: form.elements.qrCodeLabel.value.trim(),
      headerText: form.elements.headerText.value.trim(),
      footerMessage: form.elements.footerMessage.value.trim(),
      thankYouMessage: form.elements.thankYouMessage.value.trim(),
      returnPolicyText: form.elements.returnPolicyText.value.trim(),
      showTinOnReceipt: form.elements.showTinOnReceipt.checked,
      showVatBreakdown: form.elements.showVatBreakdown.checked,
      showCashierName: form.elements.showCashierName.checked,
      showLoyaltyPoints: form.elements.showLoyaltyPoints.checked
    };
  }

  function taxProfileForBranch(settings, storeId) {
    const key = String(storeId || "").trim();
    return taxProfileFields(key && settings.storeProfiles && settings.storeProfiles[key] || {});
  }

  function receiptProfileForBranch(settings, storeId, businessInfo, branch) {
    const key = String(storeId || "").trim();
    const source = key ? settings.receiptProfiles && settings.receiptProfiles[key] || {} : {};
    return receiptProfileFields(source, businessInfo, branch);
  }

  function setTaxProfileForBranch(settings, storeId, profile) {
    const key = String(storeId || "").trim();
    const next = Object.assign({}, normalizeTaxSettings(settings));
    if (key) {
      next.storeProfiles = Object.assign({}, next.storeProfiles, { [key]: taxProfileFields(profile) });
      return next;
    }
    return Object.assign(next, taxProfileFields(profile));
  }

  function setReceiptProfileForBranch(settings, storeId, profile) {
    const key = String(storeId || "").trim();
    const next = Object.assign({}, normalizeTaxSettings(settings));
    if (key) {
      next.receiptProfiles = Object.assign({}, next.receiptProfiles, { [key]: receiptProfileStorageFields(profile) });
      return next;
    }
    next.receiptProfile = receiptProfileStorageFields(profile);
    return next;
  }

  function ensureBranchTaxSettings(settings, branches, businessInfo) {
    const next = Object.assign({}, normalizeTaxSettings(settings));
    next.storeProfiles = Object.assign({}, next.storeProfiles || {});
    next.receiptProfiles = Object.assign({}, next.receiptProfiles || {});
    const legacyTarget = legacyReceiptTargetBranch(next, branches);
    let changed = false;
    (branches || []).forEach(function (branch) {
      const key = String(branch && branch.id || "").trim();
      if (!key) return;
      const isLegacyTarget = legacyTarget && String(legacyTarget.id) === key;
      if (!Object.prototype.hasOwnProperty.call(next.storeProfiles, key)) {
        next.storeProfiles[key] = taxProfileFields(isLegacyTarget ? next : {});
        changed = true;
      }
      if (!Object.prototype.hasOwnProperty.call(next.receiptProfiles, key)) {
        const source = isLegacyTarget ? next.receiptProfile || {} : {};
        next.receiptProfiles[key] = receiptProfileFields(source, businessInfo, branch);
        changed = true;
      }
    });
    return { settings: next, changed };
  }

  function legacyReceiptTargetBranch(settings, branches) {
    const profile = settings && settings.receiptProfile && typeof settings.receiptProfile === "object" && !Array.isArray(settings.receiptProfile)
      ? settings.receiptProfile
      : {};
    if (!branches || !branches.length || !Object.keys(profile).length) return branches && branches[0] || null;
    const profileKey = receiptBranchNameKey(profile.storeName);
    if (profileKey) {
      const matched = branches.find(function (branch) {
        return receiptBranchNameKey(branch && branch.name) === profileKey;
      });
      if (matched) return matched;
    }
    return branches[0] || null;
  }

  function receiptBranchNameKey(value) {
    return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  }

  function applyTaxProfileToForm(form, profile) {
    const next = taxProfileFields(profile);
    ensureSelectOption(form.elements.taxType, next.taxType);
    ensureSelectOption(form.elements.taxStatus, next.taxStatus);
    form.elements.taxType.value = next.taxType;
    form.elements.taxRate.value = next.taxRate;
    form.elements.tinNumber.value = next.tinNumber;
    form.elements.vatRegistrationNumber.value = next.vatRegistrationNumber;
    form.elements.taxStatus.value = next.taxStatus;
  }

  function ensureSelectOption(select, value) {
    const nextValue = String(value || "");
    if (!select || !nextValue) return;
    const exists = Array.from(select.options).some(function (option) {
      return option.value === nextValue;
    });
    if (exists) return;
    select.insertAdjacentHTML("beforeend", '<option value="' + escapeHtml(nextValue) + '">' + escapeHtml(nextValue) + "</option>");
  }

  function applyReceiptProfileToForm(form, profile) {
    const next = receiptProfileFields(profile, {}, null);
    form.elements.storeName.value = next.storeName;
    form.elements.businessName.value = next.businessName;
    form.elements.address.value = next.address;
    form.elements.contactNumber.value = next.contactNumber;
    form.elements.emailAddress.value = next.emailAddress;
    form.elements.websiteUrl.value = normalizedWebsiteUrl(next.websiteUrl) || next.websiteUrl;
    form.elements.qrCodeLabel.value = next.qrCodeLabel;
    form.elements.headerText.value = next.headerText;
    form.elements.footerMessage.value = next.footerMessage;
    form.elements.thankYouMessage.value = next.thankYouMessage;
    form.elements.returnPolicyText.value = next.returnPolicyText;
    form.elements.showTinOnReceipt.checked = next.showTinOnReceipt;
    form.elements.showVatBreakdown.checked = next.showVatBreakdown;
    form.elements.showCashierName.checked = next.showCashierName;
    form.elements.showLoyaltyPoints.checked = next.showLoyaltyPoints;
  }

  async function populateTaxBranchSelector(page, select) {
    return populateBranchSelector(page, select, TAX_INFO_KEY + ".selectedBranchId", { hideSingleManager: true });
  }

  function refreshTaxBranchSelector(page) {
    window.setTimeout(function () {
      if (window.SakamotoResizeFilterSelects) window.SakamotoResizeFilterSelects(page);
    }, 0);
  }

  function uniqueStoresById(branches) {
    const seen = new Set();
    return (branches || []).reduce(function (result, branch) {
      const id = Number(branch && branch.id);
      const name = String(branch && branch.name || "").trim();
      if (!Number.isInteger(id) || id <= 0 || !name || seen.has(id)) return result;
      seen.add(id);
      result.push({
        id,
        name,
        address: String(branch.address || ""),
        city: String(branch.city || ""),
        province: String(branch.province || ""),
        postalCode: String(branch.postalCode || branch.postal_code || ""),
        country: String(branch.country || "")
      });
      return result;
    }, []);
  }

  function formatTaxRate(value) {
    const raw = String(value == null ? "" : value).trim();
    if (!raw) return "-";
    const numeric = Number(raw);
    if (!Number.isFinite(numeric)) return raw.endsWith("%") ? raw : raw + "%";
    return Number(numeric.toFixed(2)).toString() + "%";
  }

  function taxStatusClass(value) {
    return String(value || "unknown").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  }

  function taxTypeOptions(currentValue) {
    const current = String(currentValue || "");
    const options = ["VAT", "Non-VAT"];
    if (current && !options.includes(current)) options.push(current);
    return options.map(function (type) {
      return '<option value="' + escapeHtml(type) + '"' + (current === type ? " selected" : "") + ">" + escapeHtml(type) + "</option>";
    }).join("");
  }

  function receiptToggle(name, label, checked) {
    return '<label class="receipt-toggle-row"><span>' + escapeHtml(label) + '</span><span class="receipt-switch"><input type="checkbox" name="' + escapeHtml(name) + '"' + (checked ? " checked" : "") + '><span class="receipt-switch-ui"></span></span></label>';
  }

  function storeAddress(branch) {
    if (!branch) return "";
    return [branch.address, branch.city, branch.province, branch.postalCode, branch.country].filter(Boolean).join(", ");
  }

  function formatPeso(value) {
    return "PHP " + Number(value || 0).toLocaleString("en-PH", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function normalizedWebsiteUrl(value) {
    return window.SakamotoReceiptQr
      ? window.SakamotoReceiptQr.normalizeWebsiteUrl(value)
      : String(value || "").trim();
  }

  function websiteStatusForValue(value) {
    return window.SakamotoReceiptQr
      ? window.SakamotoReceiptQr.statusForValue(value)
      : { label: String(value || "").trim() ? "Active" : "Not Configured", className: String(value || "").trim() ? "active" : "not-configured" };
  }

  const QR_ECC_LOW_CODEWORDS = [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28];
  const QR_ECC_LOW_BLOCKS = [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8];
  const qrRawCodewordCache = {};
  let qrGfExp = null;
  let qrGfLog = null;

  function qrCodeMarkup(value) {
    if (window.SakamotoReceiptQr) return window.SakamotoReceiptQr.svgMarkup(value, { ariaLabel: "Website QR code" });
    const matrix = buildQrMatrix(value);
    const path = matrix.map(function (row, y) {
      return row.map(function (dark, x) {
        return dark ? "M" + x + " " + y + "h1v1H" + x + "z" : "";
      }).join("");
    }).join("");
    const size = matrix.length;
    return '<svg class="receipt-qr" viewBox="0 0 ' + size + " " + size + '" role="img" aria-label="Website QR code" shape-rendering="crispEdges" focusable="false"><path d="' + path + '"></path></svg>';
  }

  function buildQrMatrix(text) {
    const bytes = qrTextBytes(text);
    const version = qrChooseVersion(bytes.length);
    if (!version) throw new Error("Website URL is too long for receipt QR.");

    const base = qrCreateBaseMatrix(version);
    const dataCodewords = qrBuildDataCodewords(bytes, version);
    const codewords = qrInterleaveBlocks(dataCodewords, version);
    qrDrawDataBits(base.matrix, base.reserved, codewords);

    let bestMatrix = null;
    let bestScore = Infinity;
    for (let mask = 0; mask < 8; mask += 1) {
      const candidate = qrCloneMatrix(base.matrix);
      qrApplyMask(candidate, base.reserved, mask);
      qrDrawFormatBits(candidate, mask);
      const score = qrPenaltyScore(candidate);
      if (score < bestScore) {
        bestScore = score;
        bestMatrix = candidate;
      }
    }
    return bestMatrix;
  }

  function qrTextBytes(text) {
    if (window.TextEncoder) return Array.from(new TextEncoder().encode(text));
    const encoded = unescape(encodeURIComponent(text));
    return Array.from(encoded).map(function (char) { return char.charCodeAt(0); });
  }

  function qrChooseVersion(byteLength) {
    for (let version = 1; version <= QR_ECC_LOW_CODEWORDS.length; version += 1) {
      const countBits = version < 10 ? 8 : 16;
      const availableBits = qrDataCodewordCount(version) * 8;
      if (4 + countBits + byteLength * 8 <= availableBits) return version;
    }
    return 0;
  }

  function qrDataCodewordCount(version) {
    return qrRawCodewordCount(version) - QR_ECC_LOW_CODEWORDS[version - 1] * QR_ECC_LOW_BLOCKS[version - 1];
  }

  function qrRawCodewordCount(version) {
    if (qrRawCodewordCache[version]) return qrRawCodewordCache[version];
    const base = qrCreateBaseMatrix(version);
    const dataModules = base.reserved.reduce(function (total, row) {
      return total + row.reduce(function (rowTotal, reserved) {
        return rowTotal + (reserved ? 0 : 1);
      }, 0);
    }, 0);
    qrRawCodewordCache[version] = Math.floor(dataModules / 8);
    return qrRawCodewordCache[version];
  }

  function qrBuildDataCodewords(bytes, version) {
    const capacityBits = qrDataCodewordCount(version) * 8;
    const bits = [];
    const appendBits = function (value, length) {
      for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1);
    };

    appendBits(4, 4);
    appendBits(bytes.length, version < 10 ? 8 : 16);
    bytes.forEach(function (byte) { appendBits(byte, 8); });
    for (let i = 0, terminator = Math.min(4, capacityBits - bits.length); i < terminator; i += 1) bits.push(0);
    while (bits.length % 8) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      codewords.push(bits.slice(i, i + 8).reduce(function (value, bit) {
        return (value << 1) | bit;
      }, 0));
    }
    for (let padIndex = 0; codewords.length < qrDataCodewordCount(version); padIndex += 1) {
      codewords.push(padIndex % 2 ? 0x11 : 0xEC);
    }
    return codewords;
  }

  function qrInterleaveBlocks(dataCodewords, version) {
    const rawCount = qrRawCodewordCount(version);
    const blockCount = QR_ECC_LOW_BLOCKS[version - 1];
    const eccLength = QR_ECC_LOW_CODEWORDS[version - 1];
    const shortBlockCount = blockCount - rawCount % blockCount;
    const shortBlockLength = Math.floor(rawCount / blockCount);
    const dataBlocks = [];
    let offset = 0;

    for (let blockIndex = 0; blockIndex < blockCount; blockIndex += 1) {
      const dataLength = shortBlockLength - eccLength + (blockIndex < shortBlockCount ? 0 : 1);
      dataBlocks.push(dataCodewords.slice(offset, offset + dataLength));
      offset += dataLength;
    }

    const eccBlocks = dataBlocks.map(function (block) {
      return qrReedSolomon(block, eccLength);
    });
    const result = [];
    const maxDataLength = Math.max.apply(null, dataBlocks.map(function (block) { return block.length; }));
    for (let i = 0; i < maxDataLength; i += 1) {
      dataBlocks.forEach(function (block) {
        if (i < block.length) result.push(block[i]);
      });
    }
    for (let i = 0; i < eccLength; i += 1) {
      eccBlocks.forEach(function (block) { result.push(block[i]); });
    }
    return result;
  }

  function qrCreateBaseMatrix(version) {
    const size = version * 4 + 17;
    const matrix = Array.from({ length: size }, function () { return Array(size).fill(false); });
    const reserved = Array.from({ length: size }, function () { return Array(size).fill(false); });
    const setFunction = function (x, y, dark) {
      if (x < 0 || y < 0 || x >= size || y >= size) return;
      matrix[y][x] = Boolean(dark);
      reserved[y][x] = true;
    };

    qrDrawFinderPattern(setFunction, 0, 0, size);
    qrDrawFinderPattern(setFunction, size - 7, 0, size);
    qrDrawFinderPattern(setFunction, 0, size - 7, size);
    qrAlignmentPositions(version).forEach(function (x) {
      qrAlignmentPositions(version).forEach(function (y) {
        const nearTopLeft = x < 9 && y < 9;
        const nearTopRight = x > size - 10 && y < 9;
        const nearBottomLeft = x < 9 && y > size - 10;
        if (!nearTopLeft && !nearTopRight && !nearBottomLeft) qrDrawAlignmentPattern(setFunction, x, y);
      });
    });
    for (let i = 8; i < size - 8; i += 1) {
      const dark = i % 2 === 0;
      setFunction(6, i, dark);
      setFunction(i, 6, dark);
    }
    qrReserveFormatBits(setFunction, size);
    setFunction(8, size - 8, true);
    if (version >= 7) qrDrawVersionBits(setFunction, version, size);
    return { matrix, reserved };
  }

  function qrDrawFinderPattern(setFunction, left, top) {
    for (let y = -1; y <= 7; y += 1) {
      for (let x = -1; x <= 7; x += 1) {
        const xx = left + x;
        const yy = top + y;
        const inPattern = x >= 0 && x <= 6 && y >= 0 && y <= 6;
        const dark = inPattern && (x === 0 || x === 6 || y === 0 || y === 6 || (x >= 2 && x <= 4 && y >= 2 && y <= 4));
        setFunction(xx, yy, dark);
      }
    }
  }

  function qrDrawAlignmentPattern(setFunction, centerX, centerY) {
    for (let y = -2; y <= 2; y += 1) {
      for (let x = -2; x <= 2; x += 1) {
        setFunction(centerX + x, centerY + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
      }
    }
  }

  function qrAlignmentPositions(version) {
    if (version === 1) return [];
    const count = Math.floor(version / 7) + 2;
    const step = version === 32 ? 26 : Math.floor((version * 4 + count * 2 + 1) / (count * 2 - 2)) * 2;
    const result = Array(count).fill(0);
    result[0] = 6;
    for (let i = count - 1, position = version * 4 + 10; i >= 1; i -= 1, position -= step) result[i] = position;
    return result;
  }

  function qrReserveFormatBits(setFunction, size) {
    for (let i = 0; i <= 5; i += 1) setFunction(8, i, false);
    setFunction(8, 7, false);
    setFunction(8, 8, false);
    setFunction(7, 8, false);
    for (let i = 9; i < 15; i += 1) setFunction(14 - i, 8, false);
    for (let i = 0; i < 8; i += 1) setFunction(size - 1 - i, 8, false);
    for (let i = 8; i < 15; i += 1) setFunction(8, size - 15 + i, false);
  }

  function qrDrawFormatBits(matrix, mask) {
    const size = matrix.length;
    const bits = qrFormatBits(mask);
    for (let i = 0; i <= 5; i += 1) matrix[i][8] = Boolean((bits >>> i) & 1);
    matrix[7][8] = Boolean((bits >>> 6) & 1);
    matrix[8][8] = Boolean((bits >>> 7) & 1);
    matrix[8][7] = Boolean((bits >>> 8) & 1);
    for (let i = 9; i < 15; i += 1) matrix[8][14 - i] = Boolean((bits >>> i) & 1);
    for (let i = 0; i < 8; i += 1) matrix[8][size - 1 - i] = Boolean((bits >>> i) & 1);
    for (let i = 8; i < 15; i += 1) matrix[size - 15 + i][8] = Boolean((bits >>> i) & 1);
    matrix[size - 8][8] = true;
  }

  function qrFormatBits(mask) {
    let data = (1 << 3) | mask;
    let remainder = data;
    for (let i = 0; i < 10; i += 1) remainder = (remainder << 1) ^ (((remainder >>> 9) & 1) ? 0x537 : 0);
    return ((data << 10) | remainder) ^ 0x5412;
  }

  function qrDrawVersionBits(setFunction, version, size) {
    const bits = qrVersionBits(version);
    for (let i = 0; i < 18; i += 1) {
      const bit = Boolean((bits >>> i) & 1);
      const a = size - 11 + i % 3;
      const b = Math.floor(i / 3);
      setFunction(a, b, bit);
      setFunction(b, a, bit);
    }
  }

  function qrVersionBits(version) {
    let remainder = version;
    for (let i = 0; i < 12; i += 1) remainder = (remainder << 1) ^ (((remainder >>> 11) & 1) ? 0x1F25 : 0);
    return (version << 12) | remainder;
  }

  function qrDrawDataBits(matrix, reserved, codewords) {
    const size = matrix.length;
    const bits = [];
    codewords.forEach(function (codeword) {
      for (let i = 7; i >= 0; i -= 1) bits.push((codeword >>> i) & 1);
    });
    let bitIndex = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vertical = 0; vertical < size; vertical += 1) {
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vertical : vertical;
        for (let column = 0; column < 2; column += 1) {
          const x = right - column;
          if (!reserved[y][x]) {
            matrix[y][x] = bitIndex < bits.length && Boolean(bits[bitIndex]);
            bitIndex += 1;
          }
        }
      }
    }
  }

  function qrApplyMask(matrix, reserved, mask) {
    for (let y = 0; y < matrix.length; y += 1) {
      for (let x = 0; x < matrix.length; x += 1) {
        if (!reserved[y][x] && qrMaskBit(mask, x, y)) matrix[y][x] = !matrix[y][x];
      }
    }
  }

  function qrMaskBit(mask, x, y) {
    switch (mask) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
      case 5: return (x * y) % 2 + (x * y) % 3 === 0;
      case 6: return ((x * y) % 2 + (x * y) % 3) % 2 === 0;
      case 7: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
      default: return false;
    }
  }

  function qrPenaltyScore(matrix) {
    const size = matrix.length;
    let score = 0;
    let darkCount = 0;

    for (let y = 0; y < size; y += 1) {
      let runColor = matrix[y][0];
      let runLength = 1;
      for (let x = 0; x < size; x += 1) {
        if (matrix[y][x]) darkCount += 1;
        if (x === 0) continue;
        if (matrix[y][x] === runColor) runLength += 1;
        else {
          if (runLength >= 5) score += runLength - 2;
          runColor = matrix[y][x];
          runLength = 1;
        }
      }
      if (runLength >= 5) score += runLength - 2;
    }

    for (let x = 0; x < size; x += 1) {
      let runColor = matrix[0][x];
      let runLength = 1;
      for (let y = 1; y < size; y += 1) {
        if (matrix[y][x] === runColor) runLength += 1;
        else {
          if (runLength >= 5) score += runLength - 2;
          runColor = matrix[y][x];
          runLength = 1;
        }
      }
      if (runLength >= 5) score += runLength - 2;
    }

    for (let y = 0; y < size - 1; y += 1) {
      for (let x = 0; x < size - 1; x += 1) {
        const color = matrix[y][x];
        if (color === matrix[y][x + 1] && color === matrix[y + 1][x] && color === matrix[y + 1][x + 1]) score += 3;
      }
    }

    score += qrFinderPenalty(matrix, false);
    score += qrFinderPenalty(matrix, true);
    score += Math.floor(Math.abs(darkCount * 100 / (size * size) - 50) / 5) * 10;
    return score;
  }

  function qrFinderPenalty(matrix, vertical) {
    const size = matrix.length;
    const pattern = [true, false, true, true, true, false, true, false, false, false, false];
    const reverse = [false, false, false, false, true, false, true, true, true, false, true];
    let score = 0;
    for (let major = 0; major < size; major += 1) {
      for (let minor = 0; minor <= size - 11; minor += 1) {
        const matchesPattern = pattern.every(function (value, index) {
          return vertical ? matrix[minor + index][major] === value : matrix[major][minor + index] === value;
        });
        const matchesReverse = reverse.every(function (value, index) {
          return vertical ? matrix[minor + index][major] === value : matrix[major][minor + index] === value;
        });
        if (matchesPattern || matchesReverse) score += 40;
      }
    }
    return score;
  }

  function qrCloneMatrix(matrix) {
    return matrix.map(function (row) { return row.slice(); });
  }

  function qrEnsureGfTables() {
    if (qrGfExp && qrGfLog) return;
    qrGfExp = Array(512).fill(0);
    qrGfLog = Array(256).fill(0);
    let value = 1;
    for (let i = 0; i < 255; i += 1) {
      qrGfExp[i] = value;
      qrGfLog[value] = i;
      value <<= 1;
      if (value & 0x100) value ^= 0x11D;
    }
    for (let i = 255; i < 512; i += 1) qrGfExp[i] = qrGfExp[i - 255];
  }

  function qrGfMultiply(left, right) {
    if (!left || !right) return 0;
    qrEnsureGfTables();
    return qrGfExp[qrGfLog[left] + qrGfLog[right]];
  }

  function qrGeneratorPolynomial(degree) {
    qrEnsureGfTables();
    let polynomial = [1];
    for (let i = 0; i < degree; i += 1) {
      const next = Array(polynomial.length + 1).fill(0);
      polynomial.forEach(function (coefficient, index) {
        next[index] ^= qrGfMultiply(coefficient, 1);
        next[index + 1] ^= qrGfMultiply(coefficient, qrGfExp[i]);
      });
      polynomial = next;
    }
    return polynomial;
  }

  function qrReedSolomon(data, eccLength) {
    const generator = qrGeneratorPolynomial(eccLength);
    const result = Array(eccLength).fill(0);
    data.forEach(function (codeword) {
      const factor = codeword ^ result[0];
      result.shift();
      result.push(0);
      for (let i = 0; i < eccLength; i += 1) result[i] ^= qrGfMultiply(generator[i + 1], factor);
    });
    return result;
  }

  function receiptPreviewMarkup(taxProfile, receiptProfile, branch, receiptType) {
    const tax = taxProfileFields(taxProfile);
    const receipt = receiptProfileFields(receiptProfile, {}, null);
    const renderer = window.SakamotoReceiptRenderer;

    if (!renderer) {
      return '<div class="receipt-preview-empty">Receipt renderer is unavailable.</div>';
    }

    const baseTransaction = receiptPreviewTransaction(receipt, tax, branch, receiptType);
    const storeId = baseTransaction.storeId || baseTransaction.store_id || baseTransaction.branchId || baseTransaction.branch_id || branch && branch.id || "";
    const receiptConfiguration = renderer.mergeReceiptConfigurationForBranch
      ? renderer.mergeReceiptConfigurationForBranch({}, storeId, receipt, tax)
      : {};
    return renderer.generateReceiptPreviewMarkup(baseTransaction, {
      receiptConfiguration,
      receiptProfile: receipt,
      taxProfile: tax,
      title: baseTransaction.receiptNumber || baseTransaction.receipt_number || "Receipt Preview"
    });
  }

  function receiptPreviewTransaction(receipt, tax, branch, receiptType) {
    const source = sampleReceiptTransaction(receipt, tax, branch);
    const configured = Object.assign({}, source, {
      branchId: source.branchId || source.branch_id || source.storeId || source.store_id || branch && branch.id || "",
      branchName: receipt.storeName || source.branchName || source.branch_name || source.storeName || source.store_name || branch && branch.name || "",
      receiptProfile: receipt,
      storeId: source.storeId || source.store_id || source.branchId || source.branch_id || branch && branch.id || "",
      storeName: receipt.storeName || source.storeName || source.store_name || source.branchName || source.branch_name || branch && branch.name || "",
      taxProfile: tax
    });
    return receiptType === "refund"
      ? sampleRefundReceiptTransaction(configured)
      : sampleSalesReceiptTransaction(configured);
  }

  function sampleSalesReceiptTransaction(transaction) {
    return Object.assign({}, transaction, {
      receiptNumber: "POS-261026-000001",
      refundAmount: 0,
      refund_amount: 0,
      remainingAmount: transaction.totalAmount,
      remaining_amount: transaction.totalAmount,
      refundType: "",
      refund_type: "",
      refundedAt: "",
      refunded_at: "",
      refunds: [],
      refundHistory: [],
      refund_history: [],
      status: "",
      receiptStatus: "",
      receipt_status: "",
      items: (transaction.items || []).map(function (item) {
        return Object.assign({}, item, { returnedQuantity: 0, returned_quantity: 0 });
      })
    });
  }

  function sampleRefundReceiptTransaction(transaction) {
    const items = (transaction.items || []).map(function (item, index) {
      return Object.assign({}, item, { returnedQuantity: index === 0 ? 1 : 0 });
    });
    const refundedItem = items[0] || { name: "Sakamoto Rice Meal", unitPrice: 129 };
    const refundAmount = Number(refundedItem.unitPrice || refundedItem.unit_price || 0);
    const refundedAt = new Date().toISOString();
    return Object.assign({}, transaction, {
      receiptNumber: "POS-261026-000001",
      status: "Partially Refunded",
      refundType: "Partial Refund",
      refundAmount,
      remainingAmount: Math.max(0, Number(transaction.totalAmount || 0) - refundAmount),
      refundedAt,
      items,
      refunds: [{
        refundReference: "RF-261026-001",
        createdAt: refundedAt,
        refundType: "Partial Refund",
        refundAmount,
        reason: "Sample refund",
        items: [{
          productName: refundedItem.name || refundedItem.itemName || "Sakamoto Rice Meal",
          quantityRefunded: 1,
          unitPrice: Number(refundedItem.unitPrice || refundedItem.unit_price || 0),
          refundAmount
        }]
      }]
    });
  }

  function sampleReceiptTransaction(receipt, tax, branch) {
    const items = [
      { name: "Cup Noodles", quantity: 1, unitPrice: 35, lineTotal: 35 },
      { name: "Bottled Water", quantity: 1, unitPrice: 20, lineTotal: 20 }
    ];
    const itemTotal = items.reduce(function (sum, item) {
      return sum + Number(item.lineTotal || 0);
    }, 0);
    const discountAmount = 15;
    const total = Math.max(0, itemTotal - discountAmount);
    return {
      receiptNumber: "POS-261026-000001",
      dateTime: new Date().toISOString(),
      storeId: branch && branch.id || "",
      branchId: branch && branch.id || "",
      storeName: receipt.storeName || branch && branch.name || "",
      branchName: receipt.storeName || branch && branch.name || "",
      cashierName: "Sample Cashier",
      paymentMethod: "Cash",
      amountReceived: 500,
      changeAmount: 500 - total,
      totalAmount: total,
      discountAmount,
      discountName: "Sample Discount",
      loyaltyPoints: receipt.showLoyaltyPoints ? 25 : "",
      items,
      receiptProfile: receipt,
      taxProfile: tax
    };
  }

  function renderBranchManagement(page) {
    const managerMode = isManagerBranchModule();
    page.innerHTML = pageShell("Branch Management", managerMode ? "View and edit your assigned branches." : "View, search, add, edit, and organize branches.", `
      ${branchManagementToolbar(managerMode)}
      <section class="panel table-panel branch-panel">
        <div class="table-header">
          <div class="branch-title-group">
            <h2>Branches</h2>
            <span class="branch-count" data-branch-count>0 branches</span>
            <span class="store-notice" data-store-notice hidden></span>
          </div>
          ${branchManagementHeaderActions(managerMode)}
        </div>
        <div class="table-wrap">
          <table class="stores-table branch-table" data-dynamic-table="true">
            <colgroup>
              <col class="branch-name-column">
              <col class="branch-location-column">
              <col class="branch-status-column">
            </colgroup>
            <thead>
              <tr>
                <th>Branch</th>
                <th>Location</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody data-branch-rows></tbody>
          </table>
        </div>
      </section>
      <div class="store-modal-backdrop hidden" data-branch-modal aria-hidden="true">
        <section class="store-modal" role="dialog" aria-modal="true" aria-labelledby="branch-form-title">
          <div class="modal-header">
            <h2 id="branch-form-title" data-branch-form-title>Add Branch</h2>
            <button class="secondary-button modal-close" type="button" data-close-branch>&times;</button>
          </div>
          <form class="store-form" data-branch-form>
            <div class="form-grid">
              <label class="field">
                <span>Branch Name</span>
                <input name="name" required>
              </label>
              <label class="field full">
                <span>Address</span>
                <input name="address" required>
              </label>
              <label class="field">
                <span>City</span>
                <input name="city" required>
              </label>
              <label class="field">
                <span>Province</span>
                <input name="province" required>
              </label>
              <label class="field">
                <span>Postal Code</span>
                <input name="postalCode" required>
              </label>
              <label class="field">
                <span>Branch Contact Number</span>
                <input name="contactNumber" type="tel" inputmode="tel" autocomplete="tel" pattern="(09\d{9}|\+639\d{9})" placeholder="09171234567" required>
              </label>
              <label class="field">
                <span>Country</span>
                <input name="country" value="Philippines" required>
              </label>
              <label class="field full">
                <span>Description</span>
                <textarea name="description"></textarea>
              </label>
            </div>
            <div class="form-actions">
              <div class="toolbar-actions">
                <button class="secondary-button" type="button" data-cancel-branch>Cancel</button>
                <button class="primary-button" type="submit" data-save-branch>Save Branch</button>
              </div>
            </div>
          </form>
        </section>
      </div>
      <div class="store-modal-backdrop hidden" data-branch-details-modal aria-hidden="true">
        <section class="store-modal branch-details-modal" role="dialog" aria-modal="true" aria-labelledby="branch-details-title">
          <div class="modal-header">
            <div>
              <h2 id="branch-details-title" data-branch-details-title>Branch Details</h2>
              <span class="branch-details-subtitle" data-branch-details-subtitle></span>
            </div>
            <button class="secondary-button modal-close" type="button" data-close-branch-details aria-label="Close branch details">&times;</button>
          </div>
          <div class="branch-details-body">
            <div class="branch-detail-item branch-detail-full">
              <span>Description</span>
              <strong data-branch-detail-description></strong>
            </div>
            <div class="branch-detail-item branch-detail-full">
              <span>Address</span>
              <strong data-branch-detail-address></strong>
            </div>
            <div class="branch-detail-item">
              <span>City</span>
              <strong data-branch-detail-city></strong>
            </div>
            <div class="branch-detail-item">
              <span>Province</span>
              <strong data-branch-detail-province></strong>
            </div>
            <div class="branch-detail-item">
              <span>Postal Code</span>
              <strong data-branch-detail-postal></strong>
            </div>
            <div class="branch-detail-item">
              <span>Contact Number</span>
              <strong data-branch-detail-contact></strong>
            </div>
            <div class="branch-detail-item">
              <span>Country</span>
              <strong data-branch-detail-country></strong>
            </div>
            <div class="branch-detail-item branch-detail-full">
              <span>Status</span>
              <strong data-branch-detail-status></strong>
            </div>
            <p class="branch-confirmation-error" data-branch-details-error role="alert" hidden></p>
          </div>
          <div class="branch-details-footer">
            <button class="secondary-button" type="button" data-close-branch-details>Close</button>
            <button class="secondary-button" type="button" data-edit-branch-details>Edit Branch</button>
            ${managerMode ? "" : '<button class="danger-button branch-status-button" type="button" data-toggle-branch-status></button>'}
          </div>
        </section>
      </div>
      <div class="modal-overlay branch-confirmation-overlay" data-deactivate-branch-modal aria-hidden="true">
        <section class="confirm-modal branch-confirmation" role="dialog" aria-modal="true" aria-labelledby="deactivate-branch-title" aria-describedby="deactivate-branch-message deactivate-branch-warning">
          <header class="branch-confirmation-header">
            <h2 id="deactivate-branch-title">Deactivate Branch</h2>
          </header>
          <div class="branch-confirmation-body">
            <p id="deactivate-branch-message">Are you sure you want to deactivate this branch?</p>
            <p id="deactivate-branch-warning">This will prevent users from performing transactions and accessing branch operations. Historical records will remain available.</p>
            <p class="branch-confirmation-error" data-deactivate-branch-error role="alert" hidden></p>
          </div>
          <footer class="branch-confirmation-footer">
            <div class="editor-actions">
              <button class="secondary-button" type="button" data-cancel-deactivate-branch>Cancel</button>
              <button class="danger-button confirm-remove-button" type="button" data-confirm-deactivate-branch>Deactivate Branch</button>
            </div>
          </footer>
        </section>
      </div>
      <div class="modal-overlay branch-confirmation-overlay" data-branch-result-modal aria-hidden="true">
        <section class="confirm-modal branch-confirmation" role="dialog" aria-modal="true" aria-labelledby="branch-result-title" aria-describedby="branch-result-message">
          <header class="branch-confirmation-header">
            <h2 id="branch-result-title" data-branch-result-title></h2>
          </header>
          <div class="branch-confirmation-body">
            <p id="branch-result-message" data-branch-result-message></p>
          </div>
          <footer class="branch-confirmation-footer">
            <div class="editor-actions">
              <button class="primary-button" type="button" data-close-branch-result>OK</button>
            </div>
          </footer>
        </section>
      </div>
    `);

    const rowsTarget = page.querySelector("[data-branch-rows]");
    const searchInput = page.querySelector("#branch-search");
    const branchCount = page.querySelector("[data-branch-count]");
    const modal = page.querySelector("[data-branch-modal]");
    const detailsModal = page.querySelector("[data-branch-details-modal]");
    const deactivateModal = page.querySelector("[data-deactivate-branch-modal]");
    const branchResultModal = page.querySelector("[data-branch-result-modal]");
    const form = page.querySelector("[data-branch-form]");
    const formTitle = page.querySelector("[data-branch-form-title]");
    const saveStoreButton = page.querySelector("[data-save-branch]");
    const tableWrap = page.querySelector(".table-wrap");

    let branches = [];
    let editingId = null;
    let returnToDetailsOnSave = null;
    let isSavingBranch = false;
    let detailsBranchId = null;
    let detailsReturnFocus = null;
    let pendingDeactivateId = null;
    let deactivateModalReturnFocus = null;

    let _branchCurrentPage = 1;
    let _branchRowsPerPage = 10;
    let _branchFilteredRows = [];

    function syncTabletBranchLayout() {
      const tablet = window.innerWidth >= 761 && window.innerWidth <= 960;
      const header = page.querySelector(".branch-panel .table-header");
      const titleGroup = page.querySelector(".branch-title-group");
      const title = titleGroup && titleGroup.querySelector("h2");
      const actions = page.querySelector(".branch-header-actions");
      const addButton = actions && actions.querySelector("[data-add-branch]");
      const searchField = actions && actions.querySelector(".search-field");
      const search = searchField && searchField.querySelector("input");
      const elements = [header, titleGroup, title, branchCount, actions, addButton, searchField, search].filter(Boolean);
      const properties = [
        "align-items", "display", "flex", "flex-direction", "flex-wrap", "font-family",
        "font-size", "font-weight", "gap", "height", "justify-content", "letter-spacing",
        "line-height", "margin", "margin-left", "max-width", "min-height", "min-width",
        "padding", "white-space", "width"
      ];

      if (!tablet) {
        elements.forEach(function (element) {
          properties.forEach(function (property) { element.style.removeProperty(property); });
        });
        return;
      }

      header.style.setProperty("align-items", "center", "important");
      header.style.setProperty("display", "flex", "important");
      header.style.setProperty("flex-direction", "row", "important");
      header.style.setProperty("flex-wrap", "nowrap", "important");
      header.style.setProperty("gap", "12px", "important");
      header.style.setProperty("min-height", "0", "important");
      header.style.setProperty("padding", "10px 12px", "important");

      titleGroup.style.setProperty("display", "flex", "important");
      titleGroup.style.setProperty("flex", "0 0 auto", "important");
      titleGroup.style.setProperty("flex-direction", "column", "important");
      titleGroup.style.setProperty("gap", "2px", "important");
      titleGroup.style.setProperty("min-width", "0", "important");
      titleGroup.style.setProperty("width", "auto", "important");

      title.style.setProperty("font-family", 'Inter, "Segoe UI", Roboto, -apple-system, BlinkMacSystemFont, Arial, Helvetica, sans-serif', "important");
      title.style.setProperty("font-size", "0.95rem", "important");
      title.style.setProperty("font-weight", "700", "important");
      title.style.setProperty("letter-spacing", "0", "important");
      title.style.setProperty("line-height", "1.2", "important");
      title.style.setProperty("margin", "0", "important");
      title.style.setProperty("white-space", "nowrap", "important");

      branchCount.style.setProperty("display", "block", "important");
      branchCount.style.setProperty("font-size", "0.72rem", "important");
      branchCount.style.setProperty("font-weight", "400", "important");
      branchCount.style.setProperty("line-height", "1.2", "important");
      branchCount.style.setProperty("white-space", "nowrap", "important");

      actions.style.setProperty("align-items", "center", "important");
      actions.style.setProperty("display", "flex", "important");
      actions.style.setProperty("flex", "1 1 auto", "important");
      actions.style.setProperty("flex-direction", "row", "important");
      actions.style.setProperty("flex-wrap", "nowrap", "important");
      actions.style.setProperty("gap", "10px", "important");
      actions.style.setProperty("justify-content", "flex-end", "important");
      actions.style.setProperty("margin-left", "auto", "important");
      actions.style.setProperty("min-width", "0", "important");
      actions.style.setProperty("width", "auto", "important");

      if (addButton) {
        addButton.style.setProperty("flex", "0 0 auto", "important");
        addButton.style.setProperty("width", "auto", "important");
        addButton.style.setProperty("white-space", "nowrap", "important");
      }

      searchField.style.setProperty("flex", "0 1 320px", "important");
      searchField.style.setProperty("max-width", "320px", "important");
      searchField.style.setProperty("min-width", "160px", "important");
      searchField.style.setProperty("width", "320px", "important");
      search.style.setProperty("min-width", "0", "important");
      search.style.setProperty("width", "100%", "important");
    }

    syncTabletBranchLayout();
    [100, 400].forEach(function (delay) {
      window.setTimeout(syncTabletBranchLayout, delay);
    });
    window.addEventListener("resize", syncTabletBranchLayout);

    function normalizeBranch(branch) {
      return {
        id: Number(branch.id),
        name: branch.name || "",
        address: branch.address || "",
        city: branch.city || "",
        province: branch.province || "",
        postalCode: branch.postalCode || branch.postal_code || "",
        contactNumber: branch.contactNumber || branch.contact_number || "",
        country: branch.country || "Philippines",
        description: branch.description || "",
        isActive: branch.isActive !== undefined ? Boolean(branch.isActive) : branch.is_active !== undefined ? Boolean(branch.is_active) : true
      };
    }

    function getTotalPages() {
      return Math.max(1, Math.ceil(_branchFilteredRows.length / _branchRowsPerPage));
    }

    function applyFilters() {
      const query = searchInput.value.trim().toLowerCase();
      _branchFilteredRows = branches.filter(function (branch) {
        return !query || [
          branch.name,
          branch.address,
          branch.city,
          branch.province,
          branch.contactNumber,
          branch.description,
          branch.isActive ? "active" : "inactive"
        ].join(" ").toLowerCase().includes(query);
      });
      _branchCurrentPage = 1;
      renderRows();
    }

    function renderRows() {
      const totalPages = getTotalPages();
      _branchCurrentPage = Math.min(Math.max(1, _branchCurrentPage), totalPages);
      if (branchCount) {
        const count = _branchFilteredRows.length;
        branchCount.textContent = count + (count === 1 ? " branch" : " branches");
      }

      if (!_branchFilteredRows.length) {
        rowsTarget.innerHTML = '<tr class="empty-row"><td colspan="' + branchTableColumnCount() + '">No branches found.</td></tr>';
        updatePagination(0, 0, 0);
        return;
      }

      const startIndex = (_branchCurrentPage - 1) * _branchRowsPerPage;
      const endIndex = startIndex + _branchRowsPerPage;
      const visible = _branchFilteredRows.slice(startIndex, endIndex);

      rowsTarget.innerHTML = visible.map(function (branch) {
        const status = branch.isActive ? "active" : "inactive";
        return `
          <tr class="branch-row" data-branch-row="${branch.id}" tabindex="0" role="button" aria-label="View details for ${escapeHtml(branch.name)}">
            <td class="store-name"><strong>${escapeHtml(branch.name)}</strong><span>${escapeHtml(branch.description || "No description")}</span></td>
            <td>${escapeHtml([branch.address, branch.city, branch.province].filter(Boolean).join(", "))}</td>
            <td><span class="status-pill ${status === "active" ? "active" : "inactive"}">${status === "active" ? "Active" : "Deactivated"}</span></td>
          </tr>
        `;
      }).join("");

      updatePagination(startIndex + 1, Math.min(endIndex, _branchFilteredRows.length), _branchFilteredRows.length);
    }

    function branchTableColumnCount() {
      return 3;
    }

    function updatePagination(rangeStart, rangeEnd, total) {
      let footer = page.querySelector(".table-footer[data-branch-pagination]");
      if (!footer) {
        footer = document.createElement("div");
        footer.className = "table-footer";
        footer.setAttribute("data-branch-pagination", "true");
        footer.innerHTML = `
          <div class="pager">
            <button type="button" class="previous-page">Previous</button>
            <button type="button" class="next-page">Next</button>
            <span>Page:</span>
            <input type="number" min="1" class="small-input page-input">
            <span data-page-total>of 1</span>
          </div>
          <div class="table-settings">
            <span>Rows per page:</span>
            <select class="rows-select">
              <option value="10">10</option>
              <option value="25">25</option>
              <option value="50">50</option>
              <option value="100">100</option>
            </select>
          </div>
        `;
        tableWrap.insertAdjacentElement("afterend", footer);

        const prevBtn = footer.querySelector(".previous-page");
        const nextBtn = footer.querySelector(".next-page");
        const pageInput = footer.querySelector(".page-input");
        const rowsSelect = footer.querySelector(".rows-select");

        rowsSelect.value = String(_branchRowsPerPage);

        rowsSelect.addEventListener("change", function () {
          _branchRowsPerPage = Number(rowsSelect.value) || 10;
          _branchCurrentPage = 1;
          renderRows();
        });

        prevBtn.addEventListener("click", function () {
          if (_branchCurrentPage > 1) {
            _branchCurrentPage--;
            renderRows();
          }
        });

        nextBtn.addEventListener("click", function () {
          if (_branchCurrentPage < getTotalPages()) {
            _branchCurrentPage++;
            renderRows();
          }
        });

        pageInput.addEventListener("change", function () {
          const totalPages = getTotalPages();
          const requested = Number(pageInput.value) || 1;
          _branchCurrentPage = Math.min(Math.max(1, requested), totalPages);
          renderRows();
        });
      }

      const totalPages = getTotalPages();
      _branchCurrentPage = Math.min(Math.max(1, _branchCurrentPage), totalPages);

      footer.dataset.totalPages = String(totalPages);

      footer.querySelector(".page-input").value = _branchCurrentPage;
      footer.querySelector("[data-page-total]").textContent = "of " + totalPages;

      const disableAll = total === 0;
      footer.querySelector(".previous-page").disabled = disableAll || _branchCurrentPage <= 1;
      footer.querySelector(".next-page").disabled = disableAll || _branchCurrentPage >= totalPages;
      footer.querySelector(".rows-select").disabled = disableAll;
    }

    function openForm(branch) {
      if (managerMode && !branch) return;
      editingId = branch ? branch.id : null;
      if (!branch) returnToDetailsOnSave = null;
      form.reset();
      form.elements.country.value = "Philippines";
      formTitle.textContent = branch ? "Edit Branch" : "Add Branch";
      resetBranchModalState(modal);
      if (branch) {
        form.elements.name.value = branch.name;
        form.elements.address.value = branch.address;
        form.elements.city.value = branch.city;
        form.elements.province.value = branch.province;
        form.elements.postalCode.value = branch.postalCode;
        form.elements.contactNumber.value = branch.contactNumber;
        form.elements.country.value = branch.country;
        form.elements.description.value = branch.description;
      }
      modal.classList.remove("hidden");
      modal.setAttribute("aria-hidden", "false");
    }

    function closeForm() {
      editingId = null;
      modal.classList.add("hidden");
      modal.setAttribute("aria-hidden", "true");
    }

    function showBranchResult(title, message) {
      page.querySelector("[data-branch-result-title]").textContent = title;
      page.querySelector("[data-branch-result-message]").textContent = message;
      branchResultModal.classList.add("open");
      branchResultModal.setAttribute("aria-hidden", "false");
      page.querySelector("[data-close-branch-result]").focus();
    }

    function closeBranchResult() {
      branchResultModal.classList.remove("open");
      branchResultModal.setAttribute("aria-hidden", "true");
    }

    function resetBranchModalState(backdrop) {
      if (!backdrop) return;
      backdrop.querySelectorAll("[aria-modal='true']").forEach(function (dialog) {
        dialog.removeAttribute("aria-hidden");
        if ("inert" in dialog) dialog.inert = false;
      });
    }

    function renderBranchDetails(branch) {
      if (!branch) return;
      page.querySelector("[data-branch-details-title]").textContent = branch.name;
      page.querySelector("[data-branch-details-subtitle]").textContent = branch.isActive ? "Active branch" : "Deactivated branch";
      page.querySelector("[data-branch-detail-description]").textContent = branch.description || "No description provided.";
      page.querySelector("[data-branch-detail-address]").textContent = branch.address || "Not provided";
      page.querySelector("[data-branch-detail-city]").textContent = branch.city || "Not provided";
      page.querySelector("[data-branch-detail-province]").textContent = branch.province || "Not provided";
      page.querySelector("[data-branch-detail-postal]").textContent = branch.postalCode || "Not provided";
      page.querySelector("[data-branch-detail-contact]").textContent = branch.contactNumber || "Not Set";
      page.querySelector("[data-branch-detail-country]").textContent = branch.country || "Not provided";
      page.querySelector("[data-branch-detail-status]").innerHTML = '<span class="status-pill ' + (branch.isActive ? "active" : "inactive") + '">' + (branch.isActive ? "Active" : "Deactivated") + "</span>";

      const statusButton = page.querySelector("[data-toggle-branch-status]");
      if (statusButton) {
        statusButton.textContent = branch.isActive ? "Deactivate Branch" : "Activate Branch";
        statusButton.classList.toggle("danger-button", branch.isActive);
        statusButton.classList.toggle("primary-button", !branch.isActive);
        statusButton.disabled = false;
      }
    }

    function openBranchDetails(branch, trigger) {
      if (!branch) return;
      detailsBranchId = branch.id;
      detailsReturnFocus = trigger || document.activeElement;
      const detailsError = page.querySelector("[data-branch-details-error]");
      if (detailsError) {
        detailsError.hidden = true;
        detailsError.textContent = "";
      }
      renderBranchDetails(branch);
      resetBranchModalState(detailsModal);
      detailsModal.classList.remove("hidden");
      detailsModal.setAttribute("aria-hidden", "false");
      const closeButton = detailsModal.querySelector("[data-close-branch-details]");
      if (closeButton) closeButton.focus();
    }

    function closeBranchDetails() {
      detailsBranchId = null;
      detailsModal.classList.add("hidden");
      detailsModal.setAttribute("aria-hidden", "true");
      if (detailsReturnFocus && detailsReturnFocus.isConnected) detailsReturnFocus.focus();
      detailsReturnFocus = null;
    }

    function refreshOpenBranchDetails() {
      const branch = branches.find(function (item) { return item.id === detailsBranchId; });
      if (branch && !detailsModal.classList.contains("hidden")) renderBranchDetails(branch);
    }

    async function loadData() {
      rowsTarget.innerHTML = '<tr class="empty-row"><td colspan="' + branchTableColumnCount() + '">Loading branches...</td></tr>';
      try {
        if (managerMode) {
          const result = await window.SakamotoApi.getStores();
          branches = (result.stores || []).map(normalizeBranch);
          _branchFilteredRows = branches.slice();
          renderRows();
          refreshOpenBranchDetails();
          return;
        }
        const result = await window.SakamotoApi.getStores({ includeInactive: true });
        branches = (result.stores || []).map(normalizeBranch);
        _branchFilteredRows = branches.slice();
        renderRows();
        refreshOpenBranchDetails();
      } catch (error) {
        rowsTarget.innerHTML = '<tr class="empty-row"><td colspan="' + branchTableColumnCount() + '">' + escapeHtml(error.message || "Unable to load branches.") + '</td></tr>';
      }
    }

    const addButton = page.querySelector("[data-add-branch]");
    if (addButton) addButton.addEventListener("click", function () { openForm(); });
    page.querySelector("[data-close-branch]").addEventListener("click", closeForm);
    page.querySelector("[data-cancel-branch]").addEventListener("click", closeForm);
    window.addEventListener("sakamoto:stores-changed", loadData);
    window.addEventListener("storage", function (event) {
      if (event.key === "sakamotoStoresUpdatedAt") loadData();
    });
    searchInput.addEventListener("input", applyFilters);
    rowsTarget.addEventListener("click", function (event) {
      const row = event.target.closest("[data-branch-row]");
      if (!row) return;
      const branch = branches.find(function (item) { return item.id === Number(row.dataset.branchRow); });
      openBranchDetails(branch, row);
    });
    rowsTarget.addEventListener("keydown", function (event) {
      if (event.key !== "Enter" && event.key !== " ") return;
      const row = event.target.closest("[data-branch-row]");
      if (!row) return;
      event.preventDefault();
      const branch = branches.find(function (item) { return item.id === Number(row.dataset.branchRow); });
      openBranchDetails(branch, row);
    });
    detailsModal.querySelectorAll("[data-close-branch-details]").forEach(function (button) {
      button.addEventListener("click", closeBranchDetails);
    });
    page.querySelector("[data-edit-branch-details]").addEventListener("click", function () {
      const branch = branches.find(function (item) { return item.id === detailsBranchId; });
      if (!branch) return;
      returnToDetailsOnSave = branch.id;
      detailsModal.classList.add("hidden");
      detailsModal.setAttribute("aria-hidden", "true");
      detailsBranchId = null;
      detailsReturnFocus = null;
      openForm(branch);
    });
    detailsModal.addEventListener("click", function (event) {
      if (event.target === detailsModal) closeBranchDetails();
    });
    const toggleBranchStatusButton = page.querySelector("[data-toggle-branch-status]");
    if (toggleBranchStatusButton) toggleBranchStatusButton.addEventListener("click", function () {
      const branch = branches.find(function (item) { return item.id === detailsBranchId; });
      if (!branch) return;
      const detailsError = page.querySelector("[data-branch-details-error]");
      if (branch.isActive) {
        pendingDeactivateId = branch.id;
        deactivateModalReturnFocus = toggleBranchStatusButton;
        const deactivateError = page.querySelector("[data-deactivate-branch-error]");
        if (deactivateError) {
          deactivateError.hidden = true;
          deactivateError.textContent = "";
        }
        deactivateModal.classList.add("open");
        deactivateModal.setAttribute("aria-hidden", "false");
        resetBranchModalState(deactivateModal);
        const deactivateButton = page.querySelector("[data-confirm-deactivate-branch]");
        if (deactivateButton) deactivateButton.focus();
        return;
      }
      toggleBranchStatusButton.disabled = true;
      toggleBranchStatusButton.textContent = "Activating...";
      window.SakamotoApi.updateStore(branch.id, Object.assign({}, branch, { status: "active" })).then(loadData).catch(function (error) {
        if (detailsError) {
          detailsError.textContent = error.message || "Unable to activate branch.";
          detailsError.hidden = false;
        }
        renderBranchDetails(branch);
      });
    });
    page.querySelector("[data-cancel-deactivate-branch]").addEventListener("click", closeDeactivateConfirm);
    page.querySelector("[data-close-branch-result]").addEventListener("click", closeBranchResult);
    branchResultModal.addEventListener("click", function (event) {
      if (event.target === branchResultModal) closeBranchResult();
    });
    const confirmDeactivateButton = page.querySelector("[data-confirm-deactivate-branch]");
    confirmDeactivateButton.addEventListener("click", function () {
      const id = pendingDeactivateId;
      const branch = branches.find(function (item) { return item.id === id; });
      if (!branch) return closeDeactivateConfirm();
      const deactivateError = page.querySelector("[data-deactivate-branch-error]");
      confirmDeactivateButton.disabled = true;
      confirmDeactivateButton.textContent = "Deactivating...";
      const nextData = Object.assign({}, branch, {
        status: "inactive"
      });
      window.SakamotoApi.updateStore(id, nextData).then(function () {
        closeDeactivateConfirm();
        return loadData();
      }).catch(function (error) {
        if (deactivateError) {
          deactivateError.textContent = error.message || "Unable to update branch status.";
          deactivateError.hidden = false;
        }
      }).finally(function () {
        confirmDeactivateButton.disabled = false;
        confirmDeactivateButton.textContent = "Deactivate Branch";
      });
    });
    deactivateModal.addEventListener("click", function (event) {
      if (event.target === deactivateModal) closeDeactivateConfirm();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && deactivateModal.classList.contains("open")) {
        event.preventDefault();
        closeDeactivateConfirm();
      } else if (event.key === "Escape" && branchResultModal.classList.contains("open")) {
        event.preventDefault();
        closeBranchResult();
      } else if (event.key === "Escape" && !detailsModal.classList.contains("hidden")) {
        event.preventDefault();
        closeBranchDetails();
      } else if (event.key === "Escape" && !modal.classList.contains("hidden")) {
        event.preventDefault();
        closeForm();
      }
    });
    function closeDeactivateConfirm() {
      pendingDeactivateId = null;
      deactivateModal.classList.remove("open");
      deactivateModal.setAttribute("aria-hidden", "true");
      if (deactivateModalReturnFocus && deactivateModalReturnFocus.isConnected) {
        deactivateModalReturnFocus.focus();
      }
      deactivateModalReturnFocus = null;
    }
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (isSavingBranch) return;
      const branchData = {
        name: form.elements.name.value.trim(),
        address: form.elements.address.value.trim(),
        city: form.elements.city.value.trim(),
        province: form.elements.province.value.trim(),
        postalCode: form.elements.postalCode.value.trim(),
        contactNumber: form.elements.contactNumber.value.trim(),
        country: form.elements.country.value.trim(),
        description: form.elements.description.value.trim()
      };
      if (!managerMode) {
        const existingBranch = branches.find(function (branch) { return branch.id === editingId; });
        branchData.status = existingBranch && !existingBranch.isActive ? "inactive" : "active";
      }
      const updatingBranch = editingId !== null;
      const updatedBranchId = editingId;
      isSavingBranch = true;
      saveStoreButton.disabled = true;
      saveStoreButton.textContent = "Saving...";
      try {
        if (updatingBranch) {
          const result = await window.SakamotoApi.updateStore(updatedBranchId, branchData);
          const updatedBranch = normalizeBranch(result.store);
          branches = branches.map(function (branch) {
            return branch.id === updatedBranch.id ? updatedBranch : branch;
          });
          applyFilters();
          const shouldReturnToDetails = returnToDetailsOnSave === updatedBranch.id;
          returnToDetailsOnSave = null;
          closeForm();
          if (shouldReturnToDetails) {
            openBranchDetails(updatedBranch, detailsReturnFocus);
          }
          showBranchResult(
            "Branch Updated Successfully",
            "The branch information has been updated successfully."
          );
        } else if (managerMode) {
          toast(page, "Managers cannot add new branches.");
        } else {
          await window.SakamotoApi.saveStore(branchData);
          closeForm();
          await loadData();
          toast(page, "Branch saved successfully.");
        }
      } catch (error) {
        if (updatingBranch) {
          showBranchResult(
            "Failed to Update Branch",
            "Unable to update the branch information. Please try again."
          );
        } else {
          toast(page, error.message || "Unable to save branch.");
        }
      } finally {
        isSavingBranch = false;
        saveStoreButton.disabled = false;
        saveStoreButton.textContent = "Save Branch";
      }
    });

    (function () {
      var contactInput = form.elements.contactNumber;
      function sanitizePhone(value) {
        var result = String(value).replace(/[^\d+]/g, "");
        var hasLeadingPlus = result.charAt(0) === "+";
        result = result.replace(/\+/g, "");
        return hasLeadingPlus ? "+" + result : result;
      }
      contactInput.addEventListener("input", function () {
        contactInput.value = sanitizePhone(contactInput.value);
      });
    })();

    loadData();
  }

  function renderLoyaltySettings(page, data) {
    let settings = normalizeLoyaltySettings(data);
    const managerMode = isManagerBranchModule();
    const readOnly = managerMode;
    const previewPurchaseAmount = 250;
    page.innerHTML = pageShell("Loyalty Settings", "Configure the global loyalty rules used by POS, receipts, reports, customer QR, and customer rewards.", `
      ${loyaltySettingsToolbar()}
      <form class="loyalty-settings-form" data-loyalty-settings-form>
        <section class="panel store-admin-card loyalty-summary-card" aria-label="Loyalty settings summary">
          <div class="loyalty-summary-grid">
            <div class="loyalty-summary-item">
              <span>Loyalty Program Status</span>
              <strong><span class="status-pill active" data-loyalty-summary-status>Enabled</span></strong>
            </div>
            <div class="loyalty-summary-item">
              <span>Current Earning Rule</span>
              <strong data-loyalty-summary-rule></strong>
            </div>
            <div class="loyalty-summary-item">
              <span>Minimum Purchase</span>
              <strong data-loyalty-summary-minimum></strong>
            </div>
            <div class="loyalty-summary-item">
              <span>Point Expiration</span>
              <strong data-loyalty-summary-expiration></strong>
            </div>
          </div>
        </section>
        ${settingsCard("1. Loyalty Program", [
          loyaltyToggleDetail("loyaltyEnabled", "Enable Loyalty Program", "Allow customers to earn and use loyalty points across the POS.", settings.loyaltyEnabled, readOnly),
          loyaltyToggleDetail("earningEnabled", "Enable Point Earning", "Award points on qualifying completed purchases.", settings.earningEnabled, readOnly),
          loyaltyToggleDetail("redemptionEnabled", "Enable Point Redemption", "Allow customers to redeem points for configured redeemable items.", settings.redemptionEnabled, readOnly)
        ])}
        ${settingsCard("2. Point Earning Configuration", [
          '<div class="loyalty-earning-sentence"><span>Earn</span><label class="loyalty-number-field"><input name="pointsPerAmount" aria-label="Points earned" type="number" min="1" step="1" required value="' + escapeHtml(settings.pointsPerAmount) + '"' + (readOnly ? " disabled" : "") + '></label><span data-loyalty-inline-point-label>point</span><span>for every</span><label class="loyalty-money-field"><span aria-hidden="true">PHP</span><input name="amountPerPoint" aria-label="Amount spent per earning rule" type="number" min="0.01" step="0.01" required value="' + escapeHtml(settings.amountPerPoint) + '"' + (readOnly ? " disabled" : "") + '></label><span>spent</span></div>',
          '<label class="field loyalty-minimum-field"><span>Minimum Purchase</span><div class="loyalty-money-field full"><span aria-hidden="true">PHP</span><input name="minimumPurchase" aria-label="Minimum purchase" type="number" min="0" step="0.01" value="' + escapeHtml(settings.minimumPurchase) + '"' + (readOnly ? " disabled" : "") + '></div><small>Minimum transaction amount required before customers can earn points. Set to 0 for no minimum.</small></label>'
        ])}
        ${settingsCard("3. Point Expiration", [
          '<p class="loyalty-card-helper">Select how long points remain valid before they expire.</p>',
          '<div class="loyalty-radio-list">' + loyaltyExpirationRadio("none", "No Expiration", settings.expirationMode, readOnly) + loyaltyExpirationRadio("30", "30 Days", settings.expirationMode, readOnly) + loyaltyExpirationRadio("90", "90 Days", settings.expirationMode, readOnly) + loyaltyExpirationRadio("365", "1 Year", settings.expirationMode, readOnly) + '</div>'
        ])}
        ${settingsCard("4. Live Preview", [
          '<p class="loyalty-card-helper">Preview the points awarded for a standard purchase using the current values.</p>',
          '<div class="loyalty-preview-card" aria-live="polite"><div><span>Purchase Amount</span><strong data-loyalty-preview-amount></strong></div><div><span>Customer Earns</span><strong data-loyalty-preview-points>0 Points</strong></div></div>',
          '<p class="loyalty-preview-note">Actual checkout calculations use the saved global loyalty settings.</p>'
        ])}
        <div class="store-admin-actions settings-actions loyalty-save-actions">
          <span class="store-notice" data-store-notice hidden></span>
          ${readOnly ? '<span class="store-notice">Settings are read-only.</span>' : '<button class="primary-button" type="submit">Save Loyalty Settings</button>'}
        </div>
      </form>
    `);

    const form = page.querySelector("[data-loyalty-settings-form]");

    function refreshPreviews() {
      const next = readOnly ? settings : loyaltySettingsFromForm(form);
      const points = loyaltyPreviewPoints(next, previewPurchaseAmount);
      const status = page.querySelector("[data-loyalty-summary-status]");
      status.textContent = next.loyaltyEnabled ? "Enabled" : "Disabled";
      status.classList.toggle("active", Boolean(next.loyaltyEnabled));
      page.querySelector("[data-loyalty-summary-rule]").textContent = loyaltyEarningRuleText(next);
      page.querySelector("[data-loyalty-summary-minimum]").textContent = loyaltyMoneyText(next.minimumPurchase);
      page.querySelector("[data-loyalty-summary-expiration]").textContent = loyaltyExpirationText(next);
      page.querySelector("[data-loyalty-preview-amount]").textContent = loyaltyMoneyText(previewPurchaseAmount);
      page.querySelector("[data-loyalty-preview-points]").textContent = points > 0 ? formatLoyaltyPoints(points) : "No points earned";
      page.querySelector("[data-loyalty-inline-point-label]").textContent = Number(next.pointsPerAmount || 0) === 1 ? "point" : "points";
    }

    refreshPreviews();
    form.addEventListener("input", refreshPreviews);
    form.addEventListener("change", refreshPreviews);
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (readOnly) return;
      try {
        settings = loyaltySettingsFromForm(form);
        await saveSettings("loyalty-settings", LOYALTY_SETTINGS_KEY, settings);
        refreshPreviews();
        toast(page, "Loyalty settings saved.");
      } catch (error) {
        toast(page, error.message || "Unable to save loyalty settings.");
      }
    });
  }

async function loadUserNotificationModulePreferences() {
    if (!window.SakamotoApi || !window.SakamotoApi.getNotificationModulePreferences) {
      return defaultUserNotificationPreferences();
    }
    try {
      const result = await window.SakamotoApi.getNotificationModulePreferences();
      return notificationPreferencesFromApi(result);
    } catch (_) {
      return defaultUserNotificationPreferences();
    }
  }

  function defaultUserNotificationPreferences() {
    return Object.assign({ lowStockAlerts: false, emailNotifications: false }, DEFAULT_USER_NOTIFICATION_MODULES);
  }

  function notificationPreferenceEnabled(value) {
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value === 1;
    const normalized = String(value == null ? "" : value).trim().toLowerCase();
    return ["1", "true", "yes", "on", "enabled"].includes(normalized);
  }

  function notificationPreferencesFromApi(value) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const preferences = defaultUserNotificationPreferences();
    Object.keys(preferences).forEach(function (key) {
      preferences[key] = notificationPreferenceEnabled(source[key]);
    });
    return preferences;
  }

  async function saveUserNotificationModulePreferences(preferences) {
    if (!window.SakamotoApi || !window.SakamotoApi.saveNotificationModulePreferences) {
      throw new Error("Notification preferences service is unavailable.");
    }
    const result = await window.SakamotoApi.saveNotificationModulePreferences(preferences);
    return result && typeof result === "object" ? result : preferences;
  }

  async function loadSecuritySettings() {
    if (!window.SakamotoApi || !window.SakamotoApi.getSecuritySettings) {
      return null;
    }
    try {
      const result = await window.SakamotoApi.getSecuritySettings();
      return result.settings || null;
    } catch (_) {
      return null;
    }
  }

  async function saveSecuritySettings(settings) {
    if (!window.SakamotoApi || !window.SakamotoApi.saveSecuritySettings) {
      throw new Error("Security settings service is unavailable.");
    }
    const result = await window.SakamotoApi.saveSecuritySettings(settings);
    return result.settings || settings;
  }

function renderSettings(page, data) {
    let settings = normalizeBranchSettings(Object.assign(defaults(SETTINGS_KEY), data || {}));
    let dataForForm = settingsProfileFields(settings);
    let userNotificationModules = {};
    let securitySettings = null;
    const isManager = isManagerBranchModule();

    const defaultNotificationModules = Object.assign({}, DEFAULT_USER_NOTIFICATION_MODULES);
    const defaultLowStockAlerts = false;
    const defaultEmailNotifications = false;

    function buildNotificationRows(modules) {
      const rows = [
        toggle("lowStockAlerts", "Enable low stock notifications", modules.lowStockAlerts === true),
        toggle("emailNotifications", "Send automatic notification emails", modules.emailNotifications === true),
        notificationModuleToggle("inventory", "Inventory activity", modules.inventory === true),
        notificationModuleToggle("purchaseOrders", "Purchase order activity", modules.purchaseOrders === true),
        notificationModuleToggle("transfers", "Transfer activity", modules.transfers === true),
        notificationModuleToggle("sales", "Sales activity", modules.sales === true),
        notificationModuleToggle("loyalty", "Loyalty activity", modules.loyalty === true),
        notificationModuleToggle("system", "System alerts", modules.system === true)
      ];
      return rows;
    }

    function buildSecurityRows(secSettings) {
      return [
        toggle("requireManagerOverrideVoids", "Manager authorization for voids (always required)", true, true),
        toggle("requireManagerOverrideRefunds", "Require manager authorization for refunds", secSettings.requireManagerOverrideRefunds),
        toggle("requireManagerOverrideDiscounts", "Require manager authorization for restricted discounts", secSettings.requireManagerOverrideDiscounts),
        field("sessionTimeout", "Session Timeout (minutes)", secSettings.sessionTimeout, "number")
      ];
    }

    let initialHtml = `
      ${storeSettingsToolbar()}
      <form class="settings-grid" data-settings-form>
    `;

    if (!isManager) {
      initialHtml += `
        <div class="settings-security-group">
          ${settingsCard("Security Preferences", buildSecurityRows(securitySettings || {
            requireManagerOverrideRefunds: dataForForm.requireManagerOverrideRefunds,
            requireManagerOverrideDiscounts: dataForForm.requireManagerOverrideDiscounts,
            sessionTimeout: dataForForm.sessionTimeout
          }))}
          ${settingsCard("Inventory Alert Preferences", [
            '<label class="setting-row"><span class="inventory-alert-setting-label">Near-Expiry Alert</span><select name="nearExpiryAlertMonths" aria-label="Near-Expiry Alert">' +
              RECEIPT_RETENTION_MONTHS.map(function (months) {
                return '<option value="' + months + '"' + (dataForForm.nearExpiryAlertMonths === months ? " selected" : "") + ">" + months + " months before expiration</option>";
              }).join("") +
            "</select></label>"
          ])}
          ${settingsCard("E-Receipt Display & Expiration Settings", [
            '<p class="receipt-retention-description">Choose how long customers can access their electronic receipts. After the selected period, expired receipts will no longer appear in the customer&#39;s receipt history.</p>',
            '<label class="setting-row"><span>E-Receipt Availability</span><select name="receiptRetentionMonths" aria-label="E-Receipt retention period">' +
              ["3", "4", "5", "6"].map(function (months) {
                return '<option value="' + months + '"' + (dataForForm.receiptRetentionMonths === months ? " selected" : "") + ">" + months + " Months</option>";
              }).join("") +
            "</select></label>"
          ])}
        </div>
      `;
    }

    initialHtml += `
        ${settingsCard("Notification Preferences", buildNotificationRows({
          lowStockAlerts: defaultLowStockAlerts,
          emailNotifications: defaultEmailNotifications,
          ...defaultNotificationModules
        }))}
        <div class="store-admin-actions settings-actions">
          <span class="store-notice" data-store-notice hidden></span>
          <button class="primary-button" type="submit">Save Settings</button>
        </div>
      </form>
    `;

    page.innerHTML = pageShell("Branch Settings", isManager ? "Configure branch-level behavior for receipts and notification preferences." : "Configure owner-level behavior for receipts, preferences, notifications, and security.", initialHtml);

loadUserNotificationModulePreferences().then(function (modules) {
      userNotificationModules = modules;
      const form = page.querySelector("[data-settings-form]");
      if (form) {
        form.querySelectorAll("[data-notification-module]").forEach(function (input) {
          input.checked = false;
        });
        const lowStockInput = form.elements.lowStockAlerts;
        if (lowStockInput) lowStockInput.checked = false;
        const emailInput = form.elements.emailNotifications;
        if (emailInput) emailInput.checked = false;
        form.querySelectorAll("[data-notification-module]").forEach(function (input) {
          const key = input.getAttribute("data-notification-module");
          if (key && userNotificationModules[key] !== undefined) {
            input.checked = userNotificationModules[key] === true;
          }
        });
        if (lowStockInput && userNotificationModules.lowStockAlerts !== undefined) {
          lowStockInput.checked = userNotificationModules.lowStockAlerts === true;
        }
        if (emailInput && userNotificationModules.emailNotifications !== undefined) {
          emailInput.checked = userNotificationModules.emailNotifications === true;
        }
      }
    });

    if (!isManager) {
      loadSecuritySettings().then(function (secSettings) {
        securitySettings = secSettings;
        const form = page.querySelector("[data-settings-form]");
        if (form && secSettings) {
          const refundsInput = form.elements.requireManagerOverrideRefunds;
          const discountsInput = form.elements.requireManagerOverrideDiscounts;
          const sessionTimeoutInput = form.elements.sessionTimeout;
          if (refundsInput) refundsInput.checked = secSettings.requireManagerOverrideRefunds !== false;
          if (discountsInput) discountsInput.checked = secSettings.requireManagerOverrideDiscounts !== false;
          if (sessionTimeoutInput) sessionTimeoutInput.value = secSettings.sessionTimeout || "30";
        }
      });
    }

    const form = page.querySelector("[data-settings-form]");
    const storeSelect = page.querySelector("[data-store-filter]");

    function selectedBranchId() {
      return String(storeSelect && storeSelect.value || "").trim();
    }

    function loadSelectedSettingsProfile() {
      if (!isManager) return;
      applySettingsProfileToForm(form, settingsProfileForBranch(settings, selectedBranchId()));
      refreshTaxBranchSelector(page);
    }

    if (storeSelect) {
      storeSelect.addEventListener("change", function () {
        try {
          window.localStorage.setItem(SETTINGS_KEY + ".selectedBranchId", selectedBranchId());
        } catch (_) {}
        loadSelectedSettingsProfile();
      });
      populateBranchSelector(page, storeSelect, SETTINGS_KEY + ".selectedBranchId", { hideSingleManager: true }).then(function (nextStores) {
        loadSelectedSettingsProfile();
      });
    }

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      const branchId = selectedBranchId();
      if (isManager && !branchId) {
        toast(page, "Select a branch before saving settings.");
        return;
      }

      const notificationModules = {};
      form.querySelectorAll("[data-notification-module]").forEach(function (input) {
        const key = input.getAttribute("data-notification-module");
        if (key) notificationModules[key] = input.checked;
      });
      const notificationPreferences = {
        lowStockAlerts: form.elements.lowStockAlerts ? form.elements.lowStockAlerts.checked : true,
        emailNotifications: form.elements.emailNotifications ? form.elements.emailNotifications.checked : true,
        ...notificationModules
      };

      try {
        await saveUserNotificationModulePreferences(notificationPreferences);

        if (!isManager) {
          const securityPrefs = {
            requireManagerOverrideRefunds: form.elements.requireManagerOverrideRefunds ? form.elements.requireManagerOverrideRefunds.checked : true,
            requireManagerOverrideDiscounts: form.elements.requireManagerOverrideDiscounts ? form.elements.requireManagerOverrideDiscounts.checked : true,
            sessionTimeout: form.elements.sessionTimeout ? form.elements.sessionTimeout.value : "30"
          };
          await saveSecuritySettings(securityPrefs);
        }

        const currentProfile = isManager ? settingsProfileForBranch(settings, branchId) : settingsProfileFields(settings);
        const next = settingsProfileFromForm(form, currentProfile);
        settings = isManager
          ? setSettingsProfileForBranch(settings, branchId, next)
          : Object.assign(normalizeBranchSettings(settings), next);
        await saveSettings("settings", SETTINGS_KEY, withoutNotificationPreferenceFields(settings));
        toast(page, "Settings saved.");
      } catch (error) {
        toast(page, error.message || "Unable to save settings.");
      }
    });
  }

  function withoutNotificationPreferenceFields(value) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const next = Object.assign({}, source);
    delete next.lowStockAlerts;
    delete next.emailNotifications;
    delete next.notificationModules;
    delete next.notification_modules;
    ["branchSettings", "storeSettings"].forEach(function (field) {
      if (!next[field] || typeof next[field] !== "object" || Array.isArray(next[field])) return;
      next[field] = Object.keys(next[field]).reduce(function (result, storeId) {
        result[storeId] = withoutNotificationPreferenceFields(next[field][storeId]);
        return result;
      }, {});
    });
    return next;
  }

  function settingsCard(title, rows) {
    return '<section class="panel store-admin-card settings-card"><div class="panel-header"><h2>' + escapeHtml(title) + '</h2></div><div class="settings-stack">' + rows.join("") + "</div></section>";
  }

  function toggle(name, label, checked, disabled) {
    return '<label class="setting-row"><span>' + escapeHtml(label) + '</span><input type="checkbox" name="' + escapeHtml(name) + '"' + (checked ? " checked" : "") + (disabled ? " disabled" : "") + "></label>";
  }

  function notificationModuleToggle(key, label, checked) {
    return '<label class="setting-row notification-module-row"><span>' + escapeHtml(label) + '</span><input type="checkbox" data-notification-module="' + escapeHtml(key) + '"' + (checked === true ? " checked" : "") + "></label>";
  }

  function loyaltyToggle(name, label, checked, disabled) {
    return '<label class="setting-row"><span>' + escapeHtml(label) + '</span><input type="checkbox" name="' + escapeHtml(name) + '"' + (checked ? " checked" : "") + (disabled ? " disabled" : "") + "></label>";
  }

  function loyaltyToggleDetail(name, label, description, checked, disabled) {
    return '<label class="loyalty-toggle-row"><span class="loyalty-toggle-copy"><strong>' + escapeHtml(label) + '</strong><small>' + escapeHtml(description) + '</small></span><input type="checkbox" name="' + escapeHtml(name) + '"' + (checked ? " checked" : "") + (disabled ? " disabled" : "") + "></label>";
  }

  function loyaltyExpirationRadio(value, label, current, disabled) {
    return '<label class="loyalty-radio-row"><input type="radio" name="expirationMode" value="' + escapeHtml(value) + '"' + (expirationModeValue(current) === value ? " checked" : "") + (disabled ? " disabled" : "") + '><span>' + escapeHtml(label) + '</span></label>';
  }

  function loyaltyMoneyText(value) {
    return "PHP " + trimNumber(Number(value || 0));
  }

  function loyaltyEarningRuleText(settings) {
    const config = normalizeLoyaltySettings(settings);
    return loyaltyMoneyText(config.amountPerPoint) + " = " + formatLoyaltyPoints(config.pointsPerAmount);
  }

  function loyaltyExpirationText(settings) {
    const config = normalizeLoyaltySettings(settings);
    if (config.expirationMode === "none") return "No Expiration";
    if (config.expirationMode === "30") return "30 Days";
    if (config.expirationMode === "90") return "90 Days";
    if (config.expirationMode === "365") return "1 Year";
    return "No Expiration";
  }

  function formatLoyaltyPoints(value) {
    const points = Math.max(0, Math.floor(Number(value || 0)));
    return formatNumberCompact(points) + " " + (points === 1 ? "Point" : "Points");
  }

  function formatNumberCompact(value) {
    return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(Number(value || 0));
  }

  function field(name, label, value, type) {
    return '<label class="field"><span>' + escapeHtml(label) + '</span><input type="' + escapeHtml(type || "text") + '" name="' + escapeHtml(name) + '" value="' + escapeHtml(value) + '"></label>';
  }

  function signedPoints(value) {
    const number = Number(value || 0);
    return (number > 0 ? "+" : "") + number;
  }

  function formatDateTime(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleString("en-PH", {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function injectStyles() {
    if (document.querySelector("#owner-store-module-styles")) return;
    const style = document.createElement("style");
    style.id = "owner-store-module-styles";
    style.textContent = `
      .owner-page .store-admin-page{display:grid;gap:16px;font-family:Arial,Helvetica,sans-serif!important}
      .owner-page .page-title span{display:block;margin-top:4px;color:#667085;font-size:.9rem;font-weight:650}
      .owner-page .store-info-top-filters{display:flex;align-items:center;justify-content:flex-start;gap:14px;flex-wrap:nowrap;position:relative;z-index:7000;overflow:visible;width:100%;padding-top:8px}
      .owner-page .store-info-top-filters>.filter-row{display:flex;align-items:center;gap:12px;flex:1 1 auto;flex-wrap:wrap;min-width:0;width:auto;overflow:visible}
      .owner-page .store-info-top-filters .filter-control{flex:0 0 auto;min-width:124px;width:auto}
      .owner-page .store-info-top-filters>.owner-user-card,.owner-page .store-info-top-filters>.manager-user-card{align-self:center;flex:0 0 auto;margin-left:auto;margin-right:0;margin-bottom:0}
      .owner-page .branch-top-filters{display:flex;align-items:center;justify-content:flex-start;gap:14px;flex-wrap:nowrap;position:relative;z-index:7000;overflow:visible;width:100%;padding-top:8px}
      .owner-page .branch-top-filters>.filter-row{display:flex;align-items:center;gap:12px;flex:1 1 auto;flex-wrap:wrap;min-width:0;width:auto;overflow:visible}
      .owner-page .branch-top-filters>.filter-row>.search-field{flex:0 1 320px;min-width:min(320px,100%);width:320px}
      .owner-page .branch-top-filters>.filter-row>.primary-button{flex:0 0 auto;width:auto;white-space:nowrap}
      .owner-page .branch-top-filters>.owner-user-card,.owner-page .branch-top-filters>.manager-user-card{align-self:center;flex:0 0 auto;margin-left:auto;margin-right:0;margin-bottom:0}
      .owner-page .loyalty-top-filters{display:flex;align-items:center;justify-content:flex-start;gap:14px;flex-wrap:nowrap;position:relative;z-index:7000;overflow:visible;width:100%;padding-top:8px}
      .owner-page .loyalty-top-filters>.owner-user-card,.owner-page .loyalty-top-filters>.manager-user-card{align-self:center;flex:0 0 auto;margin-left:auto;margin-right:0;margin-bottom:0}
      .owner-page .settings-top-filters{display:flex;align-items:center;justify-content:flex-start;gap:14px;flex-wrap:nowrap;position:relative;z-index:7000;overflow:visible;width:100%;padding-top:8px}
      .owner-page .settings-top-filters>.filter-row{display:flex;align-items:center;gap:12px;flex:1 1 auto;flex-wrap:wrap;min-width:0;width:auto;overflow:visible}
      .owner-page .settings-top-filters .filter-control{flex:0 0 auto;min-width:124px;width:auto}
      .owner-page .settings-top-filters>.owner-user-card,.owner-page .settings-top-filters>.manager-user-card{align-self:center;flex:0 0 auto;margin-left:auto;margin-right:0;margin-bottom:0}
      .owner-page .tax-store-toolbar{display:flex;align-items:center;justify-content:flex-start;gap:12px;flex-wrap:wrap;position:relative;z-index:7000;overflow:visible}
      .owner-page .tax-store-toolbar .filter-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap;overflow:visible}
      .owner-page .tax-top-filters{display:flex;align-items:center;justify-content:flex-start;gap:14px;flex-wrap:nowrap;position:relative;z-index:7000;overflow:visible;width:100%;padding-top:8px}
      .owner-page .tax-top-filters>.filter-row{display:flex;align-items:center;gap:12px;flex:1 1 auto;flex-wrap:wrap;min-width:0;width:auto;overflow:visible}
      .owner-page .tax-top-filters .filter-control{flex:0 0 auto;min-width:124px;width:auto}
      .owner-page .tax-top-filters>.owner-user-card,.owner-page .tax-top-filters>.manager-user-card{align-self:center;flex:0 0 auto;margin-left:auto;margin-right:0;margin-bottom:0}
      html.sakamoto-owner-desktop-profile-toolbar .owner-page :where(.store-info-top-filters,.branch-top-filters,.loyalty-top-filters,.settings-top-filters,.tax-top-filters).owner-profile-toolbar-host{align-items:center!important;display:flex!important;flex-flow:row nowrap!important;justify-content:flex-start!important;width:100%!important}
      html.sakamoto-owner-desktop-profile-toolbar .owner-page :where(.store-info-top-filters,.branch-top-filters,.loyalty-top-filters,.settings-top-filters,.tax-top-filters).owner-profile-toolbar-host>.filter-row{align-items:center!important;display:flex!important;flex:1 1 auto!important;flex-wrap:nowrap!important;justify-content:flex-start!important;min-width:0!important;order:0!important;width:auto!important}
      html.sakamoto-owner-desktop-profile-toolbar .owner-page :where(.store-info-top-filters,.branch-top-filters,.loyalty-top-filters,.settings-top-filters,.tax-top-filters).owner-profile-toolbar-host>.owner-notification-shell,
      html.sakamoto-owner-desktop-profile-toolbar .owner-page :where(.store-info-top-filters,.branch-top-filters,.loyalty-top-filters,.settings-top-filters,.tax-top-filters).owner-profile-toolbar-host>.owner-user-card{flex:0 0 auto!important;order:0!important}
      html.sakamoto-owner-desktop-profile-toolbar .owner-page :where(.store-info-top-filters,.branch-top-filters,.loyalty-top-filters,.settings-top-filters,.tax-top-filters).owner-profile-toolbar-host>.owner-notification-shell{margin-left:auto!important}
      html.sakamoto-owner-desktop-profile-toolbar .owner-page :where(.store-info-top-filters,.branch-top-filters,.loyalty-top-filters,.settings-top-filters,.tax-top-filters).owner-profile-toolbar-host::after{content:none!important;display:none!important}
      @media(min-width:761px) and (max-width:1280px) and (orientation:landscape){.owner-page .tax-top-filters.owner-profile-toolbar-host{align-items:flex-start!important;display:flex!important;flex-flow:row wrap!important;column-gap:12px!important;row-gap:12px!important;justify-content:flex-start!important;width:100%!important}.owner-page .tax-top-filters.owner-profile-toolbar-host>.owner-notification-shell,.owner-page .tax-top-filters.owner-profile-toolbar-host>.owner-user-card{flex:0 0 auto!important;order:1!important}.owner-page .tax-top-filters.owner-profile-toolbar-host>.owner-notification-shell{margin-left:auto!important}.owner-page .tax-top-filters.owner-profile-toolbar-host>.owner-notification-shell+.owner-user-card{margin-left:0!important}.owner-page .tax-top-filters.owner-profile-toolbar-host::after{content:""!important;display:block!important;flex:0 0 100%!important;height:0!important;order:1!important;pointer-events:none!important}.owner-page .tax-top-filters.owner-profile-toolbar-host>.filter-row{align-items:center!important;display:flex!important;flex:1 0 100%!important;flex-wrap:wrap!important;gap:8px!important;justify-content:flex-start!important;min-width:0!important;order:2!important;width:100%!important}.owner-page .tax-top-filters.owner-profile-toolbar-host>.filter-row>.filter-control{flex:0 0 auto!important;max-width:100%!important;min-width:0!important;width:fit-content!important}}
      .owner-page .tax-receipt-page{display:grid;gap:16px;min-width:0;max-width:100%;overflow:visible}
      .owner-page .tax-receipt-page>*{min-width:0;max-width:100%}
      .owner-page .tax-receipt-page>.tax-store-toolbar{position:relative!important;z-index:30000!important;overflow:visible!important;isolation:isolate}
      .owner-page .tax-receipt-page>.tax-store-toolbar .filter-row{position:relative!important;z-index:30001!important;overflow:visible!important}
      .owner-page .tax-receipt-page>.tax-store-toolbar .filter-control.system-select-control{position:relative!important;overflow:visible!important;z-index:30002!important}
      .owner-page .tax-receipt-page>.tax-store-toolbar .filter-control.system-select-control.system-select-open{z-index:30010!important}
      .owner-page .tax-receipt-page>.tax-store-toolbar .system-select-menu{z-index:30011!important}
      .owner-page .tax-receipt-setup-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(320px,420px);gap:16px;align-items:start}
      .owner-page .tax-receipt-config-stack{display:grid;gap:16px;min-width:0}
      .owner-page .store-admin-grid{display:grid;grid-template-columns:minmax(260px,340px) minmax(0,1fr);gap:16px;align-items:start}
      .owner-page .business-information-grid{grid-template-columns:minmax(280px,340px) minmax(0,1fr);gap:20px}
      .owner-page .business-information-grid .store-admin-card{border-color:#d8dde3;box-shadow:0 1px 2px rgba(15,23,42,.04)}
      .owner-page .business-information-grid .store-logo-card{position:sticky;top:16px}
      .owner-page .store-admin-grid.two-column{grid-template-columns:minmax(0,1fr) minmax(280px,380px)}
      .owner-page .tax-information-grid{grid-template-columns:minmax(0,1fr) minmax(300px,360px);gap:16px;align-items:start}
      .owner-page .store-admin-card{display:grid;gap:0;overflow:hidden}
      .owner-page .tax-information-grid .store-admin-card,.owner-page .tax-receipt-page .store-admin-card{align-self:start;height:auto}
      .owner-page .store-admin-card .panel-header{min-height:58px;border-bottom:1px solid #dde1e6;padding:0 18px;display:flex;align-items:center}
      .owner-page .store-admin-card .panel-header h2{margin:0;color:#111827;font-size:1rem;font-weight:750}
      .owner-page .store-logo-card{padding-bottom:18px}
      .owner-page .store-logo-card .field{padding:0 18px}
      .owner-page .store-logo-preview{height:210px;margin:18px;border:1px dashed #cfd5dd;border-radius:6px;background:#FFF1F3;display:grid;place-items:center;color:#667085;font-weight:800;overflow:hidden}
      .owner-page .store-logo-preview img{width:100%;height:100%;object-fit:contain;background:#fff}
      .owner-page .store-form-card .form-grid,.owner-page .store-admin-card .form-grid{padding:18px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
      .owner-page .tax-setup-card .form-grid,.owner-page .tax-config-grid,.owner-page .receipt-config-grid{gap:14px 16px}
      .owner-page .field{display:grid;gap:7px;color:#20242a;font-size:.86rem;font-weight:750}
      .owner-page .field.full{grid-column:1/-1}
      .owner-page .field input,.owner-page .field select,.owner-page .field textarea{min-height:42px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;font:inherit;font-weight:650;padding:0 12px;outline:none}
      .owner-page .tax-setup-card input::placeholder,.owner-page .tax-receipt-page input::placeholder,.owner-page .tax-receipt-page textarea::placeholder{color:#98a2b3;font-weight:500}
      .owner-page .field textarea{min-height:116px;padding:10px 12px;resize:vertical}
      .owner-page .store-admin-actions{border-top:1px solid #edf0f3;padding:14px 18px;display:flex;align-items:center;justify-content:flex-end;gap:12px;flex-wrap:wrap}
      .owner-page .tax-setup-card .store-admin-actions,.owner-page .tax-receipt-actions{padding:12px 18px 14px;background:#fff;border:1px solid #d8dde3;border-radius:6px}
      .owner-page .store-notice,.manager-page .store-notice{color:#16794c;font-size:.86rem;font-weight:800}
      .owner-page .tax-settings-status[data-state="error"],.manager-page .tax-settings-status[data-state="error"]{color:#b42318}
      .owner-page .tax-settings-status[data-state="unsaved"],.manager-page .tax-settings-status[data-state="unsaved"]{color:#9a6700}
      .owner-page .tax-settings-status[data-state="saving"],.manager-page .tax-settings-status[data-state="saving"]{color:#475467}
      .owner-page .tax-receipt-page .store-admin-card{border-radius:6px;box-shadow:0 1px 2px rgba(15,23,42,.04)}
      .owner-page .tax-receipt-page .store-admin-card .panel-header{min-height:46px;padding:0 14px;background:#fbfcfd}
      .owner-page .tax-receipt-page .store-admin-card .panel-header h2{font-size:.92rem;font-weight:760}
      @media(max-width:760px){.owner-page .tax-receipt-page .store-admin-card .panel-header,.manager-page .tax-receipt-page .store-admin-card .panel-header{align-items:center!important;flex-direction:row!important;justify-content:flex-start!important}}
      .owner-page .tax-receipt-page .form-grid{padding:14px}
      .owner-page .tax-receipt-page .field{gap:6px;font-size:.78rem;font-weight:720}
      .owner-page .tax-receipt-page .field input,.owner-page .tax-receipt-page .field select,.owner-page .tax-receipt-page .field textarea{box-sizing:border-box;width:100%;min-height:36px;padding:0 10px;font-size:.84rem;font-weight:600}
      .owner-page .tax-receipt-page .field textarea{min-height:74px;padding:9px 10px;line-height:1.4}
      .owner-page .website-label-row{display:flex;align-items:center;justify-content:space-between;gap:10px}
      .owner-page .website-status{display:inline-flex;align-items:center;min-height:20px;border-radius:999px;padding:0 8px;background:#eef1f4;color:#344054;font-size:.68rem;font-weight:850;line-height:1;white-space:nowrap}
      .owner-page .website-status.active{background:#dcfce7;color:#166534}
      .owner-page .website-status.invalid{background:#fee2e2;color:#991b1b}
      .owner-page .website-status.not-configured{background:#eef1f4;color:#344054}
      .owner-page .tax-config-grid{grid-template-columns:repeat(4,minmax(130px,1fr));gap:12px}
      .owner-page .tax-receipt-page .tax-config-grid .field.full{grid-column:auto / span 2}
      .owner-page .receipt-setup-stack{display:grid;gap:14px;padding:14px}
      .owner-page .receipt-config-section{display:grid;gap:10px}
      .owner-page .receipt-config-section+.receipt-config-section{border-top:1px solid #edf0f3;padding-top:14px}
      .owner-page .receipt-config-section h3{margin:0;color:#667085;font-size:.74rem;font-weight:760;letter-spacing:0;text-transform:none}
      .owner-page .receipt-config-section .form-grid{padding:0}
      .owner-page .receipt-config-section:nth-child(1) .receipt-config-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
      .owner-page .receipt-config-section:nth-child(2) .receipt-config-grid{grid-template-columns:repeat(4,minmax(145px,1fr))}
      .owner-page .receipt-qr-labels{grid-column:1/-1;display:grid;gap:9px}
      .owner-page .receipt-qr-label-grid{display:grid;grid-template-columns:1fr;gap:14px 16px}
      .owner-page .receipt-options-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
      .owner-page .receipt-toggle-row{min-height:38px;border:1px solid #edf0f3;border-radius:6px;background:#fff;padding:0 10px;display:flex;align-items:center;justify-content:space-between;gap:10px;color:#20242a;font-size:.8rem;font-weight:720}
      .owner-page .receipt-switch{position:relative;width:36px;height:20px;flex:0 0 36px}
      .owner-page .receipt-switch input{position:absolute;inset:0;opacity:0;cursor:pointer;z-index:1}
      .owner-page .receipt-switch-ui{position:absolute;inset:0;border-radius:999px;background:#c9cdd3;transition:background .18s ease}
      .owner-page .receipt-switch-ui:before{content:"";position:absolute;width:16px;height:16px;left:2px;top:2px;border-radius:999px;background:#fff;box-shadow:0 1px 2px rgba(15,23,42,.16);transition:transform .18s ease}
      .owner-page .receipt-switch input:checked+.receipt-switch-ui{background:#20242a}
      .owner-page .receipt-switch input:checked+.receipt-switch-ui:before{transform:translateX(16px)}
      .owner-page .tax-receipt-actions{border:0!important;background:transparent!important;padding:0!important;min-height:auto;justify-content:flex-end}
      .owner-page .tax-receipt-actions .primary-button{min-height:36px;padding:0 13px}
      .owner-page .receipt-preview-card{position:sticky;top:16px;overflow:hidden}
      .owner-page .receipt-preview-card .panel-header{min-height:46px;justify-content:space-between;gap:10px}
      .owner-page .receipt-preview-type{margin-left:auto;display:block;flex:0 0 auto;line-height:1}
      .owner-page .receipt-preview-type select{box-sizing:border-box;height:24px!important;width:116px!important;min-width:116px!important;max-width:116px!important;border:1px solid #d8dde3;border-radius:5px;background:#fff;color:#20242a;font-family:inherit;font-size:10px!important;font-weight:700;line-height:normal;padding:0 20px 0 6px}
      .owner-page .receipt-preview-shell{min-height:420px;max-height:calc(100vh - 154px);padding:18px;background:#FFF1F3;display:grid;align-items:start;justify-items:center;overflow:auto}
      .owner-page .receipt-preview-shell .receipt-paper{margin:0 auto!important;align-self:start}
      .owner-page .receipt-preview-empty{width:100%;min-height:160px;display:grid;place-items:center;color:#667085;font-size:.82rem;font-weight:760;text-align:center}
      .owner-page .tax-summary-card .panel-header{min-height:52px}
      .owner-page .tax-profile-list{display:grid;padding:8px 16px 10px}
      .owner-page .tax-profile-row{min-height:42px;border-bottom:1px solid #edf0f3;display:grid;grid-template-columns:minmax(120px,42%) minmax(0,1fr);gap:14px;align-items:center}
      .owner-page .tax-profile-row:last-child{border-bottom:0}
      .owner-page .tax-profile-label{color:#667085;font-size:.78rem;font-weight:750;line-height:1.35}
      .owner-page .tax-profile-value{color:#111827;font-size:.94rem;font-weight:800;text-align:right;overflow-wrap:anywhere}
      .owner-page .tax-profile-status{justify-self:end;display:inline-flex;align-items:center;min-height:24px;border-radius:999px;padding:0 10px;background:#eef1f4;color:#344054;font-size:.76rem;font-weight:850;line-height:1}
      .owner-page .tax-profile-status.registered{background:#dcfce7;color:#166534}
      .owner-page .tax-profile-status.pending{background:#fff7e6;color:#8a5a00}
      .owner-page .tax-profile-status.inactive{background:#fee2e2;color:#991b1b}
      .owner-page .tax-profile-status.exempt{background:#eef1f4;color:#344054}
      .owner-page .branch-panel .table-header-actions{display:flex;align-items:center;justify-content:flex-end;gap:12px;flex-wrap:wrap}
      .owner-page .branch-panel .table-header{gap:16px}
      .owner-page .branch-panel .branch-header-actions{margin-left:auto}
      .owner-page .store-admin-page .branch-header-actions>[data-add-branch]{font-weight:400!important}
      .owner-page .branch-panel .branch-header-actions>.search-field{flex:0 1 260px;min-width:min(260px,100%);width:260px}
      .owner-page .branch-panel .branch-header-actions>.primary-button,.owner-page .branch-panel .branch-header-actions>.danger-button{flex:0 0 auto;white-space:nowrap}
      @media(min-width:901px){.owner-page .store-admin-page .branch-panel>.table-header{box-sizing:border-box!important;display:flex!important;align-items:center!important;justify-content:space-between!important;gap:16px!important;min-height:58px!important;padding:10px 18px!important}.owner-page .store-admin-page .branch-title-group{display:flex!important;flex:0 0 auto!important;flex-direction:column!important;justify-content:center!important;gap:3px!important;min-width:0!important}.owner-page .store-admin-page .branch-title-group h2{margin:0!important;font-size:1rem!important;line-height:1.2!important}.owner-page .store-admin-page .branch-title-group .branch-count{display:block!important;margin:0!important;font-size:.72rem!important;font-weight:400!important;line-height:1.2!important}.owner-page .store-admin-page .branch-header-actions{display:flex!important;align-items:center!important;justify-content:flex-end!important;flex-wrap:nowrap!important;gap:10px!important;margin-left:auto!important;width:auto!important}.owner-page .store-admin-page .branch-header-actions>.search-field{flex:0 0 280px!important;width:280px!important;min-width:220px!important;max-width:280px!important}.owner-page .store-admin-page .branch-header-actions>.primary-button,.owner-page .store-admin-page .branch-header-actions>.danger-button{flex:0 0 auto!important;width:auto!important}}
      .owner-page .store-admin-page .branch-panel .table-wrap{width:100%;max-width:100%;overflow-x:auto}
      .owner-page .store-admin-page .branch-table{display:table!important;width:100%!important;min-width:720px!important;border-collapse:collapse!important;table-layout:fixed!important}
      .owner-page .store-admin-page .branch-table col.branch-name-column{width:30%!important}
      .owner-page .store-admin-page .branch-table col.branch-location-column{width:50%!important}
      .owner-page .store-admin-page .branch-table col.branch-status-column{width:20%!important}
      .owner-page .store-admin-page .branch-table thead{display:table-header-group!important}
      .owner-page .store-admin-page .branch-table tbody{display:table-row-group!important}
      .owner-page .store-admin-page .branch-table tr{display:table-row!important}
      .owner-page .store-admin-page .branch-table th,.owner-page .store-admin-page .branch-table td{box-sizing:border-box!important;display:table-cell!important;height:auto!important;padding:14px 18px!important;vertical-align:middle!important;white-space:normal!important}
      .owner-page .store-admin-page .branch-table th:nth-child(1),.owner-page .store-admin-page .branch-table td:nth-child(1){width:30%!important;text-align:left!important}
      .owner-page .store-admin-page .branch-table th:nth-child(2),.owner-page .store-admin-page .branch-table td:nth-child(2){width:50%!important;text-align:left!important}
      .owner-page .store-admin-page .branch-table th:nth-child(3),.owner-page .store-admin-page .branch-table td:nth-child(3){width:20%!important;text-align:center!important}
      .owner-page .store-admin-page .branch-table td:nth-child(3) .status-pill{margin-inline:auto}
      .owner-page .store-admin-page .branch-table .branch-row{cursor:pointer;transition:background-color .12s ease}
      .owner-page .store-admin-page .branch-table .branch-row:hover{background:#FFF1F3!important}
      .owner-page .store-admin-page .branch-table .branch-row:focus{outline:2px solid #344054!important;outline-offset:-2px}
      .owner-page .store-admin-page .branch-table .store-name{min-width:220px}
      .owner-page .store-admin-page .branch-table .store-name strong,.owner-page .store-admin-page .branch-table .store-name span{display:block!important;white-space:normal!important}
      .owner-page .store-admin-page .branch-table .store-name span{margin-top:6px!important;color:#667085!important;font-size:.82rem!important;font-weight:400!important;line-height:1.4!important}
      .owner-page .store-admin-page .store-modal-backdrop{position:fixed!important;inset:0!important;z-index:60000!important;background:rgba(0,0,0,.28)!important;display:flex!important;align-items:center!important;justify-content:center!important;padding:24px!important;overflow:auto!important}
      .owner-page .store-admin-page .store-modal-backdrop.hidden{display:none!important}
      .owner-page .store-admin-page .store-modal{width:min(720px,100%)!important;max-height:calc(100vh - 48px)!important;overflow:auto!important;background:#fff!important;border:1px solid #bfbfbf!important;border-radius:6px!important;box-shadow:0 18px 50px rgba(15,23,42,.18)!important}
      .owner-page .store-admin-page .modal-header{min-height:auto!important;padding:14px!important;border-bottom:1px solid #e3e3e3!important;background:#fff!important;display:flex!important;align-items:center!important;justify-content:space-between!important;gap:12px!important}
      .owner-page .store-admin-page .modal-header h2{margin:0!important;color:#222!important;font-size:1rem!important;font-weight:700!important;letter-spacing:0!important}
      .owner-page .store-admin-page .modal-close{width:34px!important;height:34px!important;min-height:34px!important;padding:0!important;font-size:1rem!important}
      @media(max-width:760px){.owner-page .store-admin-page [data-branch-modal] .modal-header{align-items:center!important;display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:10px!important;justify-content:space-between!important}.owner-page .store-admin-page [data-branch-modal] .modal-header h2{flex:1 1 auto!important;line-height:1.25!important;margin:0!important;min-width:0!important}.owner-page .store-admin-page [data-branch-modal] .modal-close{align-items:center!important;background:transparent!important;border:0!important;box-shadow:none!important;color:#667085!important;display:inline-flex!important;flex:0 0 32px!important;font-size:1.2rem!important;height:32px!important;justify-content:center!important;line-height:1!important;max-width:32px!important;min-height:32px!important;min-width:32px!important;order:0!important;padding:0!important;width:32px!important}}
      .owner-page .store-admin-page .confirm-modal{width:min(520px,100%)!important}.owner-page .store-admin-page .confirm-copy{grid-column:1/-1;margin:0;color:#344054;font-size:.94rem;font-weight:650;line-height:1.55}.owner-page .store-admin-page .danger-button{background:#b42318!important;border-color:#b42318!important;color:#fff!important}
      .owner-page .store-admin-page .branch-confirmation-overlay{display:flex!important;align-items:center!important;justify-content:center!important;padding:24px!important;overflow:auto!important;visibility:hidden!important;opacity:0!important;pointer-events:none!important}
      .owner-page .store-admin-page .branch-confirmation-overlay.open{visibility:visible!important;opacity:1!important;pointer-events:auto!important}
      .owner-page .store-admin-page .branch-confirmation{box-sizing:border-box!important;display:block!important;width:min(560px,100%)!important;max-height:calc(100vh - 48px)!important;overflow-y:auto!important;padding:0!important;background:#fff!important;border:1px solid #dde1e6!important;border-radius:6px!important;box-shadow:0 18px 50px rgba(15,23,42,.18)!important;opacity:1!important;transform:none!important}
      .owner-page .store-admin-page .branch-confirmation-header,.owner-page .store-admin-page .branch-confirmation-body,.owner-page .store-admin-page .branch-confirmation-footer{box-sizing:border-box!important;padding:24px!important}
      .owner-page .store-admin-page .branch-confirmation-header{border-bottom:1px solid #e3e3e3!important;background:#fff!important}
      .owner-page .store-admin-page .branch-confirmation-header h2{margin:0!important;color:#222!important;font-size:1rem!important;font-weight:700!important;line-height:1.4!important}
      .owner-page .store-admin-page .branch-confirmation-body{display:grid!important;gap:16px!important}
      .owner-page .store-admin-page .branch-confirmation-body p{margin:0!important;color:#555!important;font-size:.9rem!important;font-weight:400!important;line-height:1.55!important}
      .owner-page .store-admin-page .branch-confirmation-body .branch-confirmation-error{padding:10px 12px!important;border:1px solid #efb5b5!important;border-radius:6px!important;background:#fff5f0!important;color:#a61b1b!important;font-weight:650!important}
      .owner-page .store-admin-page .branch-confirmation-body .branch-confirmation-error[hidden]{display:none!important}
      .owner-page .store-admin-page .branch-confirmation-footer{border-top:1px solid #e3e3e3!important;background:#fafafa!important}
      .owner-page .store-admin-page .branch-confirmation-footer .editor-actions{display:flex!important;align-items:center!important;justify-content:flex-end!important;gap:14px!important;flex-wrap:wrap!important}
      .owner-page .store-admin-page .branch-confirmation-footer button{width:auto!important;min-width:max-content!important}
      .owner-page .store-admin-page .branch-details-modal{width:min(680px,100%)!important}
      .owner-page .store-admin-page .branch-details-subtitle{display:block;margin-top:5px;color:#667085;font-size:.82rem;font-weight:500}
      .owner-page .store-admin-page .branch-details-body{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;padding:24px}
      .owner-page .store-admin-page .branch-detail-item{display:grid;gap:7px;padding:14px;border:1px solid #e3e7ec;border-radius:6px;background:#fff}
      .owner-page .store-admin-page .branch-detail-full{grid-column:1/-1}
      .owner-page .store-admin-page .branch-detail-item>span{color:#667085;font-size:.78rem;font-weight:700}
      .owner-page .store-admin-page .branch-detail-item>strong{color:#1d2939;font-size:.92rem;font-weight:650;line-height:1.5;overflow-wrap:anywhere}
      .owner-page .store-admin-page .branch-details-body>.branch-confirmation-error{grid-column:1/-1;margin:0;padding:10px 12px;border:1px solid #efb5b5;border-radius:6px;background:#fff5f0;color:#a61b1b;font-size:.88rem;font-weight:650}
      .owner-page .store-admin-page .branch-details-body>.branch-confirmation-error[hidden]{display:none}
      .owner-page .store-admin-page .branch-details-footer{display:flex;align-items:center;justify-content:flex-end;gap:14px;padding:16px 24px;border-top:1px solid #e3e3e3;background:#fafafa}
      .owner-page .store-admin-page .branch-status-button::before{display:none!important}
      .owner-page .store-admin-page .store-form{padding:0!important}
      .owner-page .store-admin-page .store-form .form-grid{padding:16px!important;display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:14px!important}
      .owner-page .store-admin-page .store-form .form-actions{padding:12px 16px!important;border-top:1px solid #e3e3e3!important;background:#fafafa!important;display:flex!important;justify-content:flex-end!important}
      .owner-page .status-pill{display:inline-flex;align-items:center;min-height:24px;border-radius:999px;padding:0 10px;font-size:.78rem;font-weight:850;background:#fee2e2;color:#991b1b}
      .owner-page .status-pill.active{background:#dcfce7;color:#166534}.owner-page .row-actions{display:flex;gap:10px;flex-wrap:wrap}.owner-page .text-button{border:0;background:transparent;color:#20242a;font:inherit;font-size:.86rem;font-weight:800;cursor:pointer;padding:0}.owner-page .text-button:hover{text-decoration:underline}
      .owner-page .loyalty-settings-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;align-items:start;min-width:0}
      .owner-page .loyalty-summary-card,.owner-page .loyalty-save-actions{grid-column:1/-1}
      .owner-page .loyalty-summary-card{border-color:#d8dde3;box-shadow:0 1px 2px rgba(15,23,42,.04)}
      .owner-page .loyalty-summary-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));min-width:0}
      .owner-page .loyalty-summary-item{min-height:82px;display:grid;align-content:center;gap:8px;padding:18px 20px;border-right:1px solid #edf0f3;min-width:0}
      .owner-page .loyalty-summary-item:last-child{border-right:0}
      .owner-page .loyalty-summary-item span{color:#475467;font-size:.82rem;font-weight:750;line-height:1.3}
      .owner-page .loyalty-summary-item strong{min-width:0;color:#111827;font-size:1rem;font-weight:850;line-height:1.25;overflow-wrap:anywhere}
      .owner-page .loyalty-summary-item .status-pill{color:#991b1b;font-size:.78rem;font-weight:850}
      .owner-page .loyalty-summary-item .status-pill.active{color:#166534}
      .owner-page .loyalty-settings-form .settings-card{align-self:stretch}
      .owner-page .loyalty-settings-form .settings-stack{gap:14px;padding:20px}
      .owner-page .loyalty-toggle-row{min-height:72px;border:1px solid #edf0f3;border-radius:8px;background:#fff;padding:14px;display:grid;grid-template-columns:minmax(0,1fr) 20px;gap:18px;align-items:center;color:#20242a}
      .owner-page .loyalty-toggle-row input{width:18px;height:18px;accent-color:#20242a;justify-self:end}
      .owner-page .loyalty-toggle-copy{display:grid;gap:4px;min-width:0}
      .owner-page .loyalty-toggle-copy strong{color:#111827;font-size:.9rem;font-weight:800;line-height:1.25}
      .owner-page .loyalty-toggle-copy small,.owner-page .loyalty-card-helper,.owner-page .loyalty-preview-note,.owner-page .loyalty-minimum-field small{color:#667085;font-size:.8rem;font-weight:650;line-height:1.45}
      .owner-page .loyalty-card-helper,.owner-page .loyalty-preview-note{margin:0}
      .owner-page .loyalty-earning-sentence{min-height:76px;border:1px solid #edf0f3;border-radius:8px;background:#FFF1F3;padding:16px;display:flex;align-items:center;gap:9px;flex-wrap:wrap;color:#20242a;font-size:.92rem;font-weight:760;line-height:1.35}
      .owner-page .loyalty-number-field,.owner-page .loyalty-money-field{display:inline-grid;align-items:center;border:1px solid #d8dde3;border-radius:6px;background:#fff;overflow:hidden}
      .owner-page .loyalty-number-field{width:76px}
      .owner-page .loyalty-money-field{grid-template-columns:52px 100px;width:152px}
      .owner-page .loyalty-money-field.full{display:grid;width:100%}
      .owner-page .loyalty-money-field span{min-height:40px;display:flex;align-items:center;border-right:1px solid #edf0f3;background:#FFF1F3;color:#475467;font-size:.9rem;font-weight:800;justify-content:center}
      .owner-page .loyalty-number-field input,.owner-page .loyalty-money-field input{box-sizing:border-box;width:100%;min-height:40px;border:0!important;border-radius:0!important;background:#fff;color:#111827;font:inherit;font-weight:760;padding:0 12px;outline:none}
      .owner-page .loyalty-number-field input:focus,.owner-page .loyalty-money-field input:focus{box-shadow:inset 0 0 0 2px #20242a}
      .owner-page .loyalty-minimum-field{gap:9px;padding-top:2px}
      .owner-page .loyalty-radio-list{display:grid;gap:2px}
      .owner-page .loyalty-radio-row{min-height:42px;display:flex;align-items:center;gap:10px;padding:0 2px;color:#20242a;font-size:.9rem;font-weight:720}
      .owner-page .loyalty-radio-row input{width:18px;height:18px;accent-color:#20242a}
      .owner-page .loyalty-radio-custom{display:grid;grid-template-columns:minmax(130px,auto) minmax(0,150px);justify-content:start;gap:12px}
      .owner-page .loyalty-radio-custom label{display:flex;align-items:center;gap:10px}
      .owner-page .loyalty-radio-custom>input{box-sizing:border-box;width:100%;min-height:38px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;font:inherit;font-weight:650;padding:0 10px;outline:none}
      .owner-page .loyalty-radio-custom>input:disabled{background:#FFF1F3;color:#98a2b3}
      .owner-page .loyalty-preview-card{min-height:118px;border:1px solid #d8dde3;border-radius:8px;background:#FFF1F3;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:center;overflow:hidden}
      .owner-page .loyalty-preview-card>div{display:grid;gap:9px;padding:22px;min-width:0}
      .owner-page .loyalty-preview-card>div+div{border-left:1px solid #d8dde3}
      .owner-page .loyalty-preview-card span{color:#475467;font-size:.84rem;font-weight:750}
      .owner-page .loyalty-preview-card strong{color:#111827;font-size:1.2rem;font-weight:880;line-height:1.2}
      .owner-page .loyalty-preview-card>div:nth-child(2) strong{color:#16794c}
      .owner-page .loyalty-save-actions{margin-top:2px;background:#fff;border:1px solid #d8dde3;border-radius:6px}
      .owner-page .settings-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.owner-page .settings-actions{grid-column:1/-1}
      .owner-page .settings-stack{display:grid;gap:12px;padding:18px}.owner-page .setting-row{min-height:46px;border:1px solid #edf0f3;border-radius:8px;padding:0 12px;display:flex;align-items:center;justify-content:space-between;gap:16px;color:#20242a;font-size:.9rem;font-weight:750}.owner-page .setting-row .inventory-alert-setting-label{font:inherit}.owner-page .setting-row input{width:18px;height:18px;accent-color:#20242a}.owner-page .setting-row select{min-height:36px;max-width:260px;border:1px solid #d8dde3;border-radius:6px;background:#fff;color:#20242a;font:inherit;font-weight:700;padding:0 10px}.owner-page .receipt-retention-description{margin:0;color:#667085;font-size:.82rem;font-weight:600;line-height:1.5}
      @media(max-width:900px){.owner-page .store-info-top-filters{align-items:center;flex-wrap:wrap}.owner-page .store-info-top-filters>.filter-row{flex:1 0 100%;order:2;width:100%}.owner-page .store-info-top-filters>.owner-user-card,.owner-page .store-info-top-filters>.manager-user-card{margin-left:auto;order:1}.owner-page .store-info-top-filters>.filter-row>.filter-control{flex:1 1 100%;min-width:0;width:100%}}
      @media(max-width:900px){.owner-page .receipt-qr-label-grid{grid-template-columns:1fr}}
      @media(max-width:900px){.owner-page .branch-top-filters{align-items:center;flex-wrap:wrap}.owner-page .branch-top-filters>.filter-row{flex:1 0 100%;order:2;width:100%}.owner-page .branch-top-filters>.owner-user-card,.owner-page .branch-top-filters>.manager-user-card{margin-left:auto;order:1}.owner-page .branch-top-filters>.filter-row>.search-field,.owner-page .branch-top-filters>.filter-row>.primary-button{flex:1 1 100%;min-width:0;width:100%}.owner-page .branch-top-filters>.filter-row>.search-field input{width:100%}}
      @media(max-width:900px){.owner-page .loyalty-top-filters{align-items:center;flex-wrap:wrap}.owner-page .loyalty-top-filters>.owner-user-card,.owner-page .loyalty-top-filters>.manager-user-card{margin-left:auto;order:1}}
      @media(max-width:900px){.owner-page .settings-top-filters{align-items:center;flex-wrap:wrap}.owner-page .settings-top-filters>.filter-row{flex:1 0 100%;order:2;width:100%}.owner-page .settings-top-filters>.owner-user-card,.owner-page .settings-top-filters>.manager-user-card{margin-left:auto;order:1}.owner-page .settings-top-filters>.filter-row>.filter-control{flex:1 1 100%;min-width:0;width:100%}}
      @media(max-width:900px){.owner-page .tax-top-filters{align-items:center;flex-wrap:wrap}.owner-page .tax-top-filters>.filter-row{flex:1 0 100%;order:2;width:100%}.owner-page .tax-top-filters>.owner-user-card,.owner-page .tax-top-filters>.manager-user-card{margin-left:auto;order:1}.owner-page .tax-top-filters>.filter-row>.filter-control{flex:1 1 100%;min-width:0;width:100%}}
      @media(max-width:980px){.owner-page .tax-receipt-setup-layout{grid-template-columns:1fr}.owner-page .receipt-preview-card{position:static}}
      @media(max-width:900px){.owner-page .store-admin-grid,.owner-page .store-admin-grid.two-column,.owner-page .tax-information-grid,.owner-page .settings-grid,.owner-page .loyalty-settings-form{grid-template-columns:1fr}.owner-page .business-information-grid .store-logo-card{position:static}.owner-page .store-form-card .form-grid,.owner-page .store-admin-card .form-grid,.owner-page .store-admin-page .store-form .form-grid{grid-template-columns:1fr!important}.owner-page .loyalty-summary-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.owner-page .loyalty-summary-item:nth-child(2){border-right:0}.owner-page .loyalty-summary-item:nth-child(n+3){border-top:1px solid #edf0f3}.owner-page .branch-panel .table-header-actions,.owner-page .store-admin-actions{align-items:stretch}.owner-page .branch-panel .table-header-actions>*{width:100%}.owner-page .search-field{width:100%}.owner-page .search-field input{width:100%}.owner-page .store-admin-page .store-modal-backdrop{align-items:start!important;padding:16px!important}}
      @media(max-width:760px){.owner-page .store-admin-page .branch-top-filters{align-items:center!important;flex-wrap:wrap!important;gap:10px!important;padding-top:0!important;width:100%!important}.owner-page .store-admin-page .branch-panel{min-width:0!important;max-width:100%!important;overflow:hidden!important}.owner-page .store-admin-page .branch-panel .table-header{align-items:stretch!important;flex-direction:column!important;flex-wrap:nowrap!important;gap:12px!important;justify-content:flex-start!important;min-height:0!important;padding:10px 12px 12px!important;text-align:left!important;width:100%!important}.owner-page .store-admin-page .branch-panel .table-header>div:first-child{display:block!important;flex:0 0 auto!important;min-height:0!important;width:100%!important}.owner-page .store-admin-page .branch-panel .table-header h2{margin:0!important;text-align:left!important;width:100%!important}.owner-page .store-admin-page .branch-panel .branch-header-actions{align-items:stretch!important;display:flex!important;flex:0 0 auto!important;flex-direction:column!important;flex-wrap:nowrap!important;gap:10px!important;margin-left:0!important;width:100%!important}.owner-page .store-admin-page .branch-panel .branch-header-actions>.primary-button,.owner-page .store-admin-page .branch-panel .branch-header-actions>.danger-button,.owner-page .store-admin-page .branch-panel .branch-header-actions>.search-field{box-sizing:border-box!important;flex:0 0 auto!important;height:38px!important;max-height:38px!important;max-width:none!important;min-height:38px!important;min-width:0!important;width:100%!important}.owner-page .store-admin-page .branch-panel .branch-header-actions>.search-field input{height:36px!important;max-height:36px!important;min-height:0!important;min-width:0!important;width:100%!important}.owner-page .store-admin-page .branch-panel .table-wrap{display:block!important;max-height:none!important;max-width:100%!important;min-width:0!important;overflow-x:auto!important;overflow-y:visible!important;width:100%!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior-inline:contain!important}.owner-page .store-admin-page .branch-table{display:table!important;min-width:820px!important;width:100%!important}.owner-page .store-admin-page .branch-table thead{display:table-header-group!important;position:static!important;width:auto!important;height:auto!important;overflow:visible!important;clip:auto!important}.owner-page .store-admin-page .branch-table tbody{display:table-row-group!important}.owner-page .store-admin-page .branch-table tr{display:table-row!important;padding:0!important}.owner-page .store-admin-page .branch-table th,.owner-page .store-admin-page .branch-table td{display:table-cell!important;text-align:left!important;vertical-align:middle!important;white-space:nowrap!important;width:auto!important}.owner-page .store-admin-page .branch-table td::before{content:none!important;display:none!important}.owner-page .store-admin-page .branch-table .selection-cell{text-align:center!important;width:52px!important}.owner-page .store-admin-page .branch-table .store-name strong,.owner-page .store-admin-page .branch-table .store-name span{white-space:nowrap!important}.owner-page .store-admin-page .branch-table .row-actions{align-items:center!important;display:flex!important;flex-wrap:nowrap!important;gap:10px!important}.owner-page .store-admin-page .store-modal{width:100%!important;max-height:calc(100vh - 32px)!important}.owner-page .store-admin-page .store-form .form-grid{grid-template-columns:1fr!important;padding:14px!important}.owner-page .store-admin-page .store-form .form-actions{padding:12px 14px!important}.owner-page .store-admin-page .store-form .form-actions .toolbar-actions{align-items:stretch!important;display:flex!important;flex-direction:column!important;width:100%!important}.owner-page .store-admin-page .store-form .form-actions button{width:100%!important}}
      @media(max-width:480px){.owner-page .store-admin-page .branch-confirmation-overlay{padding:16px!important}.owner-page .store-admin-page .branch-confirmation{max-height:calc(100vh - 32px)!important}.owner-page .store-admin-page .branch-confirmation-header,.owner-page .store-admin-page .branch-confirmation-body,.owner-page .store-admin-page .branch-confirmation-footer{padding:24px!important}.owner-page .store-admin-page .branch-confirmation-footer .editor-actions{align-items:stretch!important;flex-direction:column!important;gap:12px!important;width:100%!important}.owner-page .store-admin-page .branch-confirmation-footer button{width:100%!important;min-width:0!important}}
      @media(max-width:600px){.owner-page .store-admin-page .branch-details-body{grid-template-columns:1fr;padding:18px}.owner-page .store-admin-page .branch-detail-full{grid-column:auto}.owner-page .store-admin-page .branch-details-footer{align-items:stretch;flex-direction:column;padding:16px 18px}.owner-page .store-admin-page .branch-details-footer button{width:100%!important}}
      @media(max-width:760px){.owner-page .store-admin-page .settings-top-filters{align-items:center!important;flex-wrap:wrap!important;gap:10px!important;padding-top:0!important;width:100%!important}.owner-page .store-admin-page .settings-top-filters>.filter-row{flex:1 0 100%!important;order:2!important;width:100%!important}.owner-page .store-admin-page .settings-top-filters .filter-control,.owner-page .store-admin-page .settings-top-filters .system-select-wrapper,.owner-page .store-admin-page .settings-top-filters .system-select-button{box-sizing:border-box!important;height:38px!important;max-width:100%!important;min-height:38px!important;min-width:0!important;width:100%!important}.owner-page .store-admin-page .settings-grid{grid-template-columns:1fr!important;gap:14px!important;min-width:0!important;width:100%!important}.owner-page .store-admin-page .settings-grid .settings-card,.owner-page .store-admin-page .settings-grid .panel-header,.owner-page .store-admin-page .settings-grid .settings-stack,.owner-page .store-admin-page .settings-grid .setting-row{overflow:visible!important}.owner-page .store-admin-page .settings-grid .panel-header{align-items:flex-start!important;height:auto!important;min-height:58px!important;padding:12px 18px!important}.owner-page .store-admin-page .settings-grid .panel-header h2{box-sizing:border-box!important;display:block!important;font-family:Arial,Helvetica,sans-serif!important;height:auto!important;line-height:1.45!important;margin:0!important;min-height:0!important;overflow:visible!important;padding:2px 0!important;white-space:normal!important}.owner-page .store-admin-page .settings-grid .settings-stack{gap:12px!important;padding:14px 16px 18px!important}.owner-page .store-admin-page .settings-grid .setting-row{box-sizing:border-box!important;display:grid!important;grid-template-columns:minmax(0,1fr) 22px!important;gap:12px!important;min-height:auto!important;padding:12px 14px!important;width:100%!important}.owner-page .store-admin-page .settings-grid .setting-row span{display:block!important;height:auto!important;line-height:1.45!important;min-height:0!important;overflow:visible!important;white-space:normal!important;word-break:normal!important;overflow-wrap:break-word!important}.owner-page .store-admin-page .settings-grid .setting-row input[type="checkbox"]{align-self:center!important;justify-self:end!important;min-width:18px!important}.owner-page .store-admin-page .settings-grid .field{gap:8px!important;min-width:0!important;width:100%!important}.owner-page .store-admin-page .settings-grid .field span{display:block!important;height:auto!important;line-height:1.45!important;overflow:visible!important;white-space:normal!important}.owner-page .store-admin-page .settings-grid .field input{box-sizing:border-box!important;min-width:0!important;width:100%!important}.owner-page .store-admin-page .settings-actions{align-items:stretch!important;display:flex!important;flex-direction:column!important;gap:10px!important;justify-content:stretch!important;padding:12px 16px!important}.owner-page .store-admin-page .settings-actions .store-notice{display:block!important;line-height:1.45!important;white-space:normal!important}.owner-page .store-admin-page .settings-actions .store-notice[hidden]{display:none!important}.owner-page .store-admin-page .settings-actions .primary-button{height:38px!important;min-height:38px!important;width:100%!important}}
      @media(max-width:760px){.owner-page .store-admin-page .loyalty-top-filters{align-items:center!important;flex-wrap:wrap!important;gap:10px!important;padding-top:0!important;width:100%!important}.owner-page .store-admin-page .loyalty-settings-form{grid-template-columns:1fr!important;gap:14px!important;min-width:0!important;width:100%!important}.owner-page .store-admin-page .loyalty-settings-form .store-admin-card,.owner-page .store-admin-page .loyalty-settings-form .panel-header,.owner-page .store-admin-page .loyalty-settings-form .settings-stack,.owner-page .store-admin-page .loyalty-settings-form .loyalty-toggle-row,.owner-page .store-admin-page .loyalty-settings-form .loyalty-toggle-copy{overflow:visible!important}.owner-page .store-admin-page .loyalty-settings-form .panel-header{align-items:flex-start!important;height:auto!important;min-height:58px!important;padding:12px 18px!important}.owner-page .store-admin-page .loyalty-settings-form .panel-header h2,.owner-page .store-admin-page .loyalty-settings-form .loyalty-toggle-copy strong,.owner-page .store-admin-page .loyalty-settings-form .loyalty-summary-item strong{box-sizing:border-box!important;display:block!important;font-family:Arial,Helvetica,sans-serif!important;height:auto!important;line-height:1.45!important;margin:0!important;min-height:0!important;overflow:visible!important;padding:2px 0!important;text-rendering:geometricPrecision!important;white-space:normal!important}.owner-page .store-admin-page .loyalty-summary-grid{display:grid!important;grid-template-columns:1fr!important;min-width:0!important}.owner-page .store-admin-page .loyalty-summary-item{align-content:start!important;border-right:0!important;border-top:1px solid #edf0f3!important;gap:6px!important;min-height:auto!important;padding:14px 16px!important}.owner-page .store-admin-page .loyalty-summary-item:first-child{border-top:0!important}.owner-page .store-admin-page .loyalty-summary-item span,.owner-page .store-admin-page .loyalty-summary-item strong{display:block!important;height:auto!important;line-height:1.35!important;min-height:0!important;overflow:visible!important;white-space:normal!important;word-break:normal!important;overflow-wrap:anywhere!important}.owner-page .store-admin-page .loyalty-summary-item strong{font-size:.98rem!important}.owner-page .store-admin-page .loyalty-summary-item .status-pill{display:inline-flex!important;width:max-content!important}.owner-page .store-admin-page .loyalty-settings-form .settings-stack{gap:14px!important;padding:14px 16px 18px!important}.owner-page .store-admin-page .loyalty-toggle-row{box-sizing:border-box!important;grid-template-columns:minmax(0,1fr) 22px!important;gap:12px!important;min-height:auto!important;padding:14px!important;width:100%!important}.owner-page .store-admin-page .loyalty-toggle-copy{min-width:0!important}.owner-page .store-admin-page .loyalty-toggle-copy strong,.owner-page .store-admin-page .loyalty-toggle-copy small{display:block!important;height:auto!important;line-height:1.45!important;overflow:visible!important;white-space:normal!important;word-break:normal!important;overflow-wrap:break-word!important}.owner-page .store-admin-page .loyalty-toggle-copy small{padding-top:1px!important}.owner-page .store-admin-page .loyalty-toggle-row input{align-self:center!important;justify-self:end!important;min-width:18px!important}.owner-page .store-admin-page .loyalty-earning-sentence{align-items:stretch!important;display:grid!important;grid-template-columns:auto minmax(70px,88px) auto!important;gap:10px!important;min-height:auto!important;padding:14px!important;width:100%!important}.owner-page .store-admin-page .loyalty-earning-sentence>span{align-self:center!important;display:inline-flex!important;height:auto!important;line-height:1.35!important;min-height:0!important;white-space:normal!important}.owner-page .store-admin-page .loyalty-earning-sentence>.loyalty-money-field{grid-column:1 / -1!important;width:100%!important}.owner-page .store-admin-page .loyalty-number-field{width:100%!important}.owner-page .store-admin-page .loyalty-money-field{grid-template-columns:52px minmax(0,1fr)!important;max-width:100%!important;width:100%!important}.owner-page .store-admin-page .loyalty-number-field input,.owner-page .store-admin-page .loyalty-money-field input{min-width:0!important;width:100%!important}.owner-page .store-admin-page .loyalty-minimum-field small,.owner-page .store-admin-page .loyalty-card-helper,.owner-page .store-admin-page .loyalty-preview-note{display:block!important;height:auto!important;line-height:1.45!important;overflow:visible!important;white-space:normal!important;word-break:normal!important;overflow-wrap:break-word!important}.owner-page .store-admin-page .loyalty-radio-row{align-items:center!important;min-height:40px!important;white-space:normal!important}.owner-page .store-admin-page .loyalty-radio-row span{line-height:1.35!important;white-space:normal!important}.owner-page .store-admin-page .loyalty-radio-custom{display:grid!important;grid-template-columns:1fr!important;gap:8px!important}.owner-page .store-admin-page .loyalty-radio-custom>input{margin-left:28px!important;width:calc(100% - 28px)!important}.owner-page .store-admin-page .loyalty-preview-card{grid-template-columns:1fr!important;min-height:auto!important}.owner-page .store-admin-page .loyalty-preview-card>div{padding:16px!important}.owner-page .store-admin-page .loyalty-preview-card>div+div{border-left:0!important;border-top:1px solid #d8dde3!important}.owner-page .store-admin-page .loyalty-save-actions{align-items:stretch!important;justify-content:stretch!important}.owner-page .store-admin-page .loyalty-save-actions .primary-button{width:100%!important}}
      @media(max-width:640px){.owner-page .loyalty-summary-grid,.owner-page .loyalty-preview-card{grid-template-columns:1fr}.owner-page .loyalty-summary-item{border-right:0;border-top:1px solid #edf0f3}.owner-page .loyalty-summary-item:first-child{border-top:0}.owner-page .loyalty-preview-card>div+div{border-left:0;border-top:1px solid #d8dde3}.owner-page .loyalty-earning-sentence{align-items:center}.owner-page .loyalty-money-field.full{width:100%}.owner-page .loyalty-radio-custom{grid-template-columns:1fr}.owner-page .loyalty-radio-custom>input{margin-left:28px;width:calc(100% - 28px)}.owner-page .loyalty-save-actions .primary-button{width:100%}}
      @media(max-width:640px){.owner-page .tax-store-toolbar,.owner-page .tax-store-toolbar .filter-row,.owner-page .tax-store-toolbar .filter-control,.manager-page .tax-store-toolbar,.manager-page .tax-store-toolbar .filter-row,.manager-page .tax-store-toolbar .filter-control{width:100%}.owner-page .tax-profile-list{padding:6px 14px 8px}.owner-page .tax-profile-row{min-height:auto;grid-template-columns:1fr;gap:4px;padding:10px 0}.owner-page .tax-profile-value{text-align:left}.owner-page .tax-profile-status{justify-self:start}.owner-page .tax-setup-card .store-admin-actions,.owner-page .tax-receipt-actions{justify-content:stretch}.owner-page .tax-setup-card .primary-button,.owner-page .tax-receipt-actions .primary-button{width:100%}.owner-page .receipt-options-grid{grid-template-columns:1fr}.owner-page .receipt-preview-shell{padding:14px}}
      @media(max-width:760px){.owner-page .tax-receipt-page .tax-store-toolbar .filter-control.system-select-control,.manager-page .tax-receipt-page .tax-store-toolbar .filter-control.system-select-control,.owner-page .tax-receipt-page .tax-store-toolbar .filter-control.system-select-control>.system-select-button,.manager-page .tax-receipt-page .tax-store-toolbar .filter-control.system-select-control>.system-select-button{box-sizing:border-box!important;width:100%!important;min-width:0!important;max-width:100%!important}}
      @media(max-width:640px){.owner-page .receipt-preview-card .panel-header{align-items:center!important;flex-direction:row!important;min-height:46px!important}.owner-page .receipt-preview-type{align-self:center!important;margin-left:auto!important}}
      @media(max-width:760px){.owner-page .store-admin-page .branch-panel .branch-header-actions>.search-field{order:1!important}.owner-page .store-admin-page .branch-panel .branch-header-actions>[data-add-branch]{font-weight:400!important;order:2!important}}
      @media(max-width:760px){.owner-page .store-admin-page .branch-table{display:table!important;width:100%!important;min-width:720px!important;table-layout:fixed!important}.owner-page .store-admin-page .branch-table thead{display:table-header-group!important}.owner-page .store-admin-page .branch-table tbody{display:table-row-group!important}.owner-page .store-admin-page .branch-table tr{display:table-row!important}.owner-page .store-admin-page .branch-table th,.owner-page .store-admin-page .branch-table td{display:table-cell!important;padding:14px 18px!important;vertical-align:middle!important}.owner-page .store-admin-page .branch-table .store-name strong,.owner-page .store-admin-page .branch-table .store-name span{display:block!important;white-space:normal!important}.owner-page .store-admin-page .branch-table .store-name span{margin-top:6px!important}}
    `;
    document.head.appendChild(style);
  }
})();
