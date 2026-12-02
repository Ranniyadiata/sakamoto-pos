const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function loadReceiptRenderer() {
  const context = {
    window: {
      localStorage: { getItem() { return ""; } },
      location: { search: "" }
    }
  };
  vm.createContext(context);
  vm.runInContext(read("assets/js/receipt-renderer.js"), context);
  return context.window.SakamotoReceiptRenderer;
}

function loadReceiptRendererWithQr() {
  const context = {
    window: {
      localStorage: { getItem() { return ""; } },
      location: { search: "" },
      SakamotoReceiptQr: {
        normalizeWebsiteUrl(value) { return String(value || "").trim(); },
        receiptSectionMarkup(value, options) {
          return `<div class="receipt-loyalty-qr"><img class="receipt-qr-image" src="data:image/png;base64,cXVpY2stc3VjY2Vzcw==" alt="Website QR code"><strong>${options.qrCodeLabel}</strong></div>`;
        }
      }
    }
  };
  vm.createContext(context);
  vm.runInContext(read("assets/js/receipt-renderer.js"), context);
  return context.window.SakamotoReceiptRenderer;
}

function loadReceiptRendererWithRealQr() {
  const context = {
    URL,
    localStorage: { getItem() { return ""; } },
    location: { search: "" }
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(read("assets/vendor/qrcode-generator.js"), context);
  vm.runInContext(read("assets/js/receipt-qr.js"), context);
  vm.runInContext(read("assets/js/receipt-renderer.js"), context);
  return context.SakamotoReceiptRenderer;
}

function receiptSection(html) {
  const match = html.match(/(<section class="receipt receipt-paper">[\s\S]*<\/section>)/);
  assert.ok(match, "receipt section should be present");
  return match[1];
}

function receiptPaperCss(html) {
  const match = html.match(/\.receipt-paper\{([^}]*)\}/);
  assert.ok(match, "receipt paper CSS should be present");
  return match[1];
}

test("receipt preview uses the same renderer output and paper CSS as print", function () {
  const renderer = loadReceiptRenderer();
  const receiptProfile = {
    storeName: "Sakamoto Main Branch",
    businessName: "Sakamoto Convenience Store",
    address: "123 Sample Street",
    contactNumber: "0999-555-0100",
    emailAddress: "main@example.com",
    headerText: "Official Receipt",
    footerMessage: "Please come again.",
    thankYouMessage: "Thank you for shopping with Sakamoto",
    returnPolicyText: "Returns accepted within 7 days with receipt.",
    showTinOnReceipt: true,
    showVatBreakdown: true,
    showCashierName: true,
    showLoyaltyPoints: true
  };
  const taxProfile = {
    taxType: "VAT",
    taxRate: "12",
    tinNumber: "123-456-789-000",
    vatRegistrationNumber: "VRN-12345",
    taxStatus: "Registered"
  };
  const transaction = {
    receiptNumber: "OR-TEST-001",
    dateTime: "2026-06-21T10:15:00+08:00",
    storeId: 7,
    branchId: 7,
    cashierName: "Sample Cashier",
    paymentMethod: "Cash",
    amountReceived: 500,
    changeAmount: 55,
    totalAmount: 445,
    loyaltyPoints: 8,
    items: [
      { name: "Rice Meal", quantity: 2, unitPrice: 150, lineTotal: 300 },
      { name: "Iced Tea", quantity: 1, unitPrice: 145, lineTotal: 145 }
    ]
  };
  const options = {
    receiptConfiguration: renderer.mergeReceiptConfigurationForStore({}, 7, receiptProfile, taxProfile),
    receiptProfile,
    taxProfile,
    title: "Preview Contract"
  };

  const printHtml = renderer.generateReceiptHTML(transaction, options);
  const previewHtml = renderer.generateReceiptPreviewMarkup(transaction, options);
  const previewReceipt = receiptSection(previewHtml);
  const printReceipt = receiptSection(printHtml);

  assert.equal(previewReceipt, printReceipt);
  assert.equal(receiptPaperCss(previewHtml), receiptPaperCss(printHtml));
  assert.match(previewHtml, /receipt-footer-text">Please come again\./);
  assert.match(previewHtml, /receipt-thank-you-text">Thank you for shopping with Sakamoto/);
  assert.ok(
    previewReceipt.indexOf("receipt-policy-text") < previewReceipt.indexOf("receipt-thank-you-text") &&
      previewReceipt.indexOf("receipt-thank-you-text") < previewReceipt.indexOf("receipt-tax-note") &&
      previewReceipt.indexOf("receipt-tax-note") < previewReceipt.indexOf("receipt-footer-text"),
    "receipt preview should render the configured footer message last"
  );
  assert.ok(
    printReceipt.indexOf("receipt-tax-note") < printReceipt.indexOf("receipt-footer-text"),
    "printed receipt should render the configured footer message last"
  );
  assert.doesNotMatch(previewHtml, /\.66rem|minmax\(0,11\.5mm\)|border:1px solid #000/);
});

test("printed receipt contains the configured branch information shown in the preview", function () {
  const renderer = loadReceiptRendererWithQr();
  const profile = {
    storeName: "Main Branch Test",
    businessName: "Sakamoto Convenience Store",
    address: "Tetuan Don Toribio, Zamboanga City",
    contactNumber: "0999-555-0100",
    emailAddress: "main@example.com",
    websiteUrl: "https://example.com",
    qrCodeLabel: "Register for rewards",
    headerText: "Official Receipt Test",
    thankYouMessage: "Thanks for shopping",
    footerMessage: "Visit us again",
    returnPolicyText: "Returns within seven days",
    showTinOnReceipt: true,
    showVatBreakdown: true,
    showCashierName: true,
    showLoyaltyPoints: true
  };
  const tax = {
    taxType: "VAT",
    taxRate: "12",
    tinNumber: "123-456-789",
    vatRegistrationNumber: "VRN-12345",
    taxStatus: "Registered"
  };
  const receipt = {
    storeId: 7,
    receiptNumber: "OR-PREVIEW-PRINT-CONTRACT",
    cashierName: "Branch Cashier",
    totalAmount: 112,
    loyaltyPoints: 5,
    items: [{ name: "Test Item", quantity: 1, unitPrice: 112, lineTotal: 112 }]
  };
  const receiptConfiguration = renderer.mergeReceiptConfigurationForStore({}, 7, profile, tax);
  const options = { receiptConfiguration };
  const printHtml = renderer.generateReceiptHTML(receipt, options);
  const previewHtml = renderer.generateReceiptPreviewMarkup(receipt, options);

  assert.equal(receiptSection(previewHtml), receiptSection(printHtml));
  for (const value of [
    profile.storeName,
    profile.businessName,
    profile.address,
    profile.contactNumber,
    profile.emailAddress,
    profile.headerText,
    profile.thankYouMessage,
    profile.footerMessage,
    profile.returnPolicyText,
    profile.qrCodeLabel,
    tax.tinNumber,
    "VAT REG: " + tax.vatRegistrationNumber,
    "Branch Cashier",
    "Loyalty Points",
    "VAT 12%"
  ]) {
    assert.ok(printHtml.includes(value), "printed receipt should contain " + value);
  }
});

test("receipt text uses the exact saved values in their configured sections", function () {
  const renderer = loadReceiptRenderer();
  const html = renderer.generateReceiptPreviewMarkup({
    storeId: 7,
    receiptNumber: "OR-LEGACY-SETTINGS",
    totalAmount: 0,
    items: []
  }, {
    receiptConfiguration: renderer.mergeReceiptConfigurationForStore({}, 7, {
      footerMessage: "Thank you for shopping with Sakamoto.",
      thankYouMessage: "Please come again."
    }, {})
  });

  assert.match(html, /receipt-footer-text">Thank you for shopping with Sakamoto\./);
  assert.match(html, /receipt-thank-you-text">Please come again\./);
});

test("store receipt preview delegates layout to the shared receipt renderer", function () {
  const storeModule = read("assets/js/owner-store-module.js");
  const ownerTaxPage = read("views/owner/store/tax-information.html");
  const managerTaxPage = read("views/manager/store/tax-information.html");

  assert.match(storeModule, /generateReceiptPreviewMarkup/);
  assert.doesNotMatch(storeModule, /getReceiptReport|getReceiptDetail/);
  assert.doesNotMatch(storeModule, /loadReceiptPreviewTransaction|previewTransaction/);
  assert.match(storeModule, /data-receipt-preview-type/);
  assert.match(storeModule, /<option value="sale">Sales Receipt<\/option>/);
  assert.match(storeModule, /<option value="refund">Refund Receipt<\/option>/);
  assert.match(storeModule, /previewTypeSelect\.addEventListener\("change", renderReceiptPreview\)/);
  assert.match(storeModule, /receiptType === "refund"\s*\?\s*sampleRefundReceiptTransaction\(configured\)\s*:\s*sampleSalesReceiptTransaction\(configured\)/);
  assert.match(storeModule, /form\.addEventListener\("input",[\s\S]*renderReceiptPreview\(\)/);
  assert.match(storeModule, /storeSelect\.addEventListener\("change",[\s\S]*loadSelectedStoreProfile\(\)/);
  assert.match(storeModule, /function receiptPreviewTransaction\(receipt, tax, store, receiptType\)[\s\S]*sampleReceiptTransaction\(receipt, tax, store\)/);
  const sampleData = storeModule.match(/function sampleReceiptTransaction\(receipt, tax, store\)[\s\S]*?\n  function renderBranchManagement/);
  assert.ok(sampleData, "settings preview sample receipt fixture should be defined");
  for (const value of ["Cup Noodles", "Bottled Water", "35", "20", "Sample Cashier"]) {
    assert.ok(sampleData[0].includes(value), "preview-only sample data should include " + value);
  }
  assert.match(storeModule, /<span>Thank You Message<\/span>\s*<input name="thankYouMessage" placeholder="Thank you for shopping with Sakamoto">[\s\S]*<span>Footer Message<\/span>\s*<input name="footerMessage" placeholder="Please come again\.">/);
  assert.match(storeModule, /footerMessage: form\.elements\.footerMessage\.value\.trim\(\)/);
  assert.match(storeModule, /thankYouMessage: form\.elements\.thankYouMessage\.value\.trim\(\)/);
  assert.doesNotMatch(storeModule, /result\.footerMessage === "Thank you for shopping with Sakamoto\."[\s\S]*result\.thankYouMessage === "Please come again\."/);
  assert.match(storeModule, /sampleRefundReceiptTransaction[\s\S]*refunds:\s*\[\{/);
  assert.match(storeModule, /receipt-preview-card \.panel-header\{align-items:center!important;flex-direction:row!important;min-height:46px!important\}/);
  assert.match(storeModule, /\.tax-receipt-page>\.tax-store-toolbar/);
  assert.match(storeModule, /z-index:30000!important/);
  assert.match(storeModule, /\.tax-receipt-page>\.tax-store-toolbar \.system-select-menu/);
  assert.doesNotMatch(storeModule, /receiptStyleMarkup\(\{ embedded: true \}\)\s*\+\s*renderer\.generateReceiptMarkup/);
  assert.match(ownerTaxPage, /owner-store-module\.js\?[^"]*sample-receipt-preview-1/);
  assert.match(managerTaxPage, /owner-store-module\.js\?[^"]*sample-receipt-preview-1/);
});

test("tax information preview renders sample transaction data with current configured settings", function () {
  const storeModule = read("assets/js/owner-store-module.js");
  const previewHelpers = storeModule.match(/  function receiptPreviewMarkup[\s\S]*?\n  function renderBranchManagement/);
  assert.ok(previewHelpers, "receipt preview helpers should be present");

  const context = {
    window: { SakamotoReceiptRenderer: loadReceiptRenderer() },
    taxProfileFields(profile) { return profile || {}; },
    receiptProfileFields(profile) { return profile || {}; }
  };
  vm.createContext(context);
  vm.runInContext(previewHelpers[0].replace(/\n  function renderBranchManagement$/, ""), context);
  context.previewTax = {
    taxType: "VAT",
    taxRate: "12",
    tinNumber: "SAMPLE-TIN-123",
    vatRegistrationNumber: "SAMPLE-VAT-456",
    taxStatus: "Registered"
  };
  context.previewReceipt = {
    storeName: "Configured Test Branch",
    businessName: "Configured Test Store",
    address: "123 Configured Avenue",
    headerText: "Configured Header",
    footerMessage: "Configured Footer",
    thankYouMessage: "Configured Thanks",
    showTinOnReceipt: true,
    showVatBreakdown: true,
    showCashierName: true,
    showLoyaltyPoints: true
  };
  context.previewStore = { id: 7, name: "Configured Test Branch" };

  const html = vm.runInContext(
    'receiptPreviewMarkup(previewTax, previewReceipt, previewStore, "sale")',
    context
  );
  const renderedReceipt = receiptSection(html);
  for (const value of [
    "Configured Test Branch",
    "Configured Test Store",
    "123 Configured Avenue",
    "Configured Header",
    "Configured Footer",
    "SAMPLE-TIN-123",
    "VAT 12%",
    "Sample Cashier",
    "Cup Noodles",
    "Bottled Water"
  ]) {
    assert.ok(renderedReceipt.includes(value), "preview should render " + value);
  }
  assert.doesNotMatch(renderedReceipt, /Real Cashier|Real Customer|Actual Purchase/);
});

test("receipt QR labels use configured values and fall back when empty", function () {
  const renderer = loadReceiptRendererWithQr();
  const transaction = { receiptNumber: "OR-QR-001", totalAmount: 0, items: [] };

  const configured = renderer.generateReceiptMarkup(transaction, {
    profile: {
      websiteUrl: "https://example.com",
      qrCodeLabel: "Scan to Continue"
    }
  });
  assert.match(configured, /Scan to Continue/);

  const fallback = renderer.generateReceiptMarkup(transaction, {
    profile: {
      websiteUrl: "https://example.com",
      qrCodeLabel: ""
    }
  });
  assert.match(fallback, /Scan Here/);
});

test("cashier reprint renderer generates a QR image when the page dependencies are loaded", function () {
  const renderer = loadReceiptRendererWithRealQr();
  const html = renderer.generateReceiptHTML({
    storeId: 2,
    receiptNumber: "POS-261026-000001",
    totalAmount: 0,
    items: []
  }, {
    receiptConfiguration: {
      receiptProfiles: {
        "2": {
          websiteUrl: "https://example.com",
          qrCodeLabel: "Visit Our Website"
        }
      }
    }
  });

  assert.match(html, /class="receipt-qr receipt-qr-image" src="data:image\/[^"]+/);
  assert.match(html, /POS-261026-000001/);
  assert.match(html, /Visit Our Website/);
  assert.match(html, /example\.com/);
});

test("current Receipt Setup overrides a transaction snapshot on real receipts", function () {
  const renderer = loadReceiptRenderer();
  const transaction = {
    storeId: 7,
    receiptNumber: "OR-LIVE-SETTINGS",
    totalAmount: 0,
    items: [],
    receiptProfile: {
      headerText: "Old Snapshot Header",
      footerMessage: "Old snapshot footer"
    }
  };
  const receiptConfiguration = renderer.mergeReceiptConfigurationForStore({}, 7, {
    headerText: "Current Receipt Setup",
    footerMessage: "Current setup footer"
  }, {});

  const html = renderer.generateReceiptHTML(transaction, { receiptConfiguration });
  const preview = renderer.generateReceiptPreviewMarkup(transaction, { receiptConfiguration });
  assert.match(html, /Current Receipt Setup/);
  assert.match(html, /Current setup footer/);
  assert.doesNotMatch(html, /Old Snapshot Header|Old snapshot footer/);
  assert.match(preview, /Current setup footer/);
  assert.ok(
    receiptSection(html).indexOf("receipt-tax-note") < receiptSection(html).indexOf("receipt-footer-text") &&
      receiptSection(preview).indexOf("receipt-tax-note") < receiptSection(preview).indexOf("receipt-footer-text"),
    "generated receipt and preview should render the current Footer Message last"
  );
});

test("saved Receipt Setup remains authoritative over direct renderer overrides", function () {
  const renderer = loadReceiptRenderer();
  const transaction = {
    storeId: 7,
    receiptNumber: "OR-AUTHORITATIVE-SETTINGS",
    totalAmount: 0,
    items: [],
    receiptProfile: { headerText: "Old transaction snapshot" }
  };
  const receiptConfiguration = renderer.mergeReceiptConfigurationForStore({}, 7, {
    headerText: "Database header",
    footerMessage: "Database footer",
    thankYouMessage: "Database thank you",
    returnPolicyText: "Database return policy"
  }, {});

  const html = renderer.generateReceiptHTML(transaction, {
    receiptConfiguration,
    receiptProfile: {
      headerText: "Caller override",
      footerMessage: "Caller footer"
    }
  });

  assert.match(html, /Database header/);
  assert.match(html, /Database footer/);
  assert.match(html, /Database thank you/);
  assert.match(html, /Database return policy/);
  assert.doesNotMatch(html, /Old transaction snapshot|Caller override|Caller footer/);
});

test("blank saved receipt text does not fall back to hardcoded copy", function () {
  const renderer = loadReceiptRenderer();
  const receiptConfiguration = renderer.mergeReceiptConfigurationForStore({}, 7, {
    headerText: "",
    footerMessage: "",
    thankYouMessage: "",
    returnPolicyText: ""
  }, {});
  const html = renderer.generateReceiptHTML({
    storeId: 7,
    receiptNumber: "OR-BLANK-SETTINGS",
    totalAmount: 0,
    items: []
  }, { receiptConfiguration });

  assert.doesNotMatch(html, /Official Receipt|Thank you for shopping|Please come again|Returns accepted within/);
});

test("receipt settings toggles control their matching printed fields and use branch tax data", function () {
  const renderer = loadReceiptRenderer();
  const transaction = {
    storeId: 7,
    receiptNumber: "OR-SETTINGS-TOGGLES",
    cashierName: "Actual Cashier",
    totalAmount: 112,
    loyaltyPoints: 4,
    items: []
  };
  const receiptConfiguration = renderer.mergeReceiptConfigurationForStore({}, 7, {
    headerText: "Saved Header",
    thankYouMessage: "Saved Thank You",
    footerMessage: "Saved Footer",
    returnPolicyText: "Saved Return Policy",
    showTinOnReceipt: true,
    showVatBreakdown: true,
    showCashierName: true,
    showLoyaltyPoints: true
  }, {
    taxType: "VAT",
    taxRate: "12",
    tinNumber: "123-456-789",
    taxStatus: "Registered"
  });

  const enabled = renderer.generateReceiptHTML(transaction, { receiptConfiguration });
  assert.match(enabled, /Saved Header/);
  assert.match(enabled, /Saved Thank You/);
  assert.match(enabled, /Saved Footer/);
  assert.match(enabled, /Saved Return Policy/);
  assert.match(enabled, /TIN: 123-456-789/);
  assert.match(enabled, /VAT 12%/);
  assert.match(enabled, /₱12\.00/);
  assert.match(enabled, /Actual Cashier/);
  assert.match(enabled, /Loyalty Points/);

  const disabledConfiguration = renderer.mergeReceiptConfigurationForStore({}, 7, {
    showTinOnReceipt: false,
    showVatBreakdown: false,
    showCashierName: false,
    showLoyaltyPoints: false
  }, {
    taxType: "VAT",
    taxRate: "12",
    tinNumber: "123-456-789",
    taxStatus: "Registered"
  });
  const disabled = renderer.generateReceiptHTML(transaction, { receiptConfiguration: disabledConfiguration });
  assert.doesNotMatch(disabled, /TIN: 123-456-789|VAT 12%|Actual Cashier|Loyalty Points/);
});

test("inactive VAT registrations do not show a VAT breakdown", function () {
  const renderer = loadReceiptRenderer();
  const configuration = renderer.mergeReceiptConfigurationForStore({}, 7, {
    showVatBreakdown: true
  }, {
    taxType: "VAT",
    taxRate: "12",
    taxStatus: "Inactive"
  });
  const html = renderer.generateReceiptHTML({
    storeId: 7,
    totalAmount: 112,
    items: []
  }, { receiptConfiguration: configuration });

  assert.doesNotMatch(html, /VAT 12%/);
});

test("branch ID selects the receipt profile and tax profile for printing", function () {
  const renderer = loadReceiptRenderer();
  const settings = {
    receiptProfile: {
      storeName: "Same Name",
      headerText: "Legacy Global Header",
      footerMessage: "Legacy Global Footer"
    },
    taxType: "VAT",
    taxRate: "99",
    tinNumber: "GLOBAL-TIN",
    receiptProfiles: {
      "7": {
        storeName: "Same Name",
        headerText: "Branch A Header",
        thankYouMessage: "Branch A thanks",
        footerMessage: "Branch A footer",
        returnPolicyText: "Branch A policy",
        showTinOnReceipt: true,
        showVatBreakdown: true,
        showCashierName: true,
        showLoyaltyPoints: false
      },
      "8": {
        storeName: "Same Name",
        headerText: "Branch B Header",
        thankYouMessage: "Branch B thanks",
        footerMessage: "Branch B footer",
        returnPolicyText: "Branch B policy",
        showTinOnReceipt: false,
        showVatBreakdown: false,
        showCashierName: false,
        showLoyaltyPoints: true
      }
    },
    storeProfiles: {
      "7": { taxType: "VAT", taxRate: "12", tinNumber: "A-TIN", taxStatus: "Registered" },
      "8": { taxType: "Non-VAT", taxRate: "0", tinNumber: "B-TIN", taxStatus: "Registered" }
    }
  };
  const common = { receiptNumber: "OR-BRANCH-TEST", storeName: "Same Name", cashierName: "Cashier A", totalAmount: 112, loyaltyPoints: 5, items: [] };

  const branchAHtml = renderer.generateReceiptHTML(Object.assign({}, common, { storeId: 7 }), { receiptConfiguration: settings });
  assert.match(branchAHtml, /Branch A Header/);
  assert.match(branchAHtml, /Branch A thanks/);
  assert.match(branchAHtml, /Branch A footer/);
  assert.match(branchAHtml, /Branch A policy/);
  assert.match(branchAHtml, /TIN: A-TIN/);
  assert.match(branchAHtml, /VAT 12%/);
  assert.match(branchAHtml, /Cashier A/);
  assert.doesNotMatch(branchAHtml, /Legacy Global|Branch B|B-TIN/);

  const branchBHtml = renderer.generateReceiptHTML(Object.assign({}, common, { storeId: 8 }), { receiptConfiguration: settings });
  assert.match(branchBHtml, /Branch B Header/);
  assert.match(branchBHtml, /Branch B thanks/);
  assert.match(branchBHtml, /Branch B footer/);
  assert.match(branchBHtml, /Branch B policy/);
  assert.match(branchBHtml, /Loyalty Points/);
  assert.doesNotMatch(branchBHtml, /Legacy Global|Branch A|B-TIN|VAT 12%|Cashier A/);

  const missingBranchProfileHtml = renderer.generateReceiptHTML(Object.assign({}, common, {
    storeId: 9,
    receiptProfile: { headerText: "Branch 9 snapshot" }
  }), { receiptConfiguration: settings });
  assert.match(missingBranchProfileHtml, /Branch 9 snapshot/);
  assert.doesNotMatch(missingBranchProfileHtml, /Legacy Global|Branch A|Branch B|GLOBAL-TIN/);
});

test("cashier prints use current branch text, tax, and QR settings over stale sale snapshots", function () {
  const renderer = loadReceiptRendererWithQr();
  const branchId = 8;
  const loadedConfiguration = renderer.mergeReceiptConfigurationForStore({}, branchId, {
    storeName: "Correct Branch",
    headerText: "Current Branch Receipt",
    websiteUrl: "https://branch.example.com",
    qrCodeLabel: "Current Branch QR"
  }, {
    taxType: "VAT",
    taxRate: "12",
    tinNumber: "CURRENT-TIN"
  });
  const sale = {
    storeId: branchId,
    receiptNumber: "OR-BRANCH-SNAPSHOT",
    totalAmount: 112,
    items: [],
    receiptProfile: {
      storeName: "Stale Branch",
      headerText: "Old Branch Receipt",
      websiteUrl: "https://stale.example.com",
      qrCodeLabel: "Old Branch QR"
    },
    taxProfile: {
      taxType: "Non-VAT",
      taxRate: "0",
      tinNumber: "OLD-TIN",
      taxStatus: "Registered"
    }
  };
  const html = renderer.generateReceiptHTML(sale, { receiptConfiguration: loadedConfiguration });

  assert.match(html, /Current Branch Receipt/);
  assert.match(html, /Correct Branch/);
  assert.match(html, /Current Branch QR/);
  assert.match(html, /receipt-qr-image/);
  assert.match(html, /CURRENT-TIN/);
  assert.match(html, /VAT 12%/);
  assert.doesNotMatch(html, /Stale Branch|Old Branch Receipt|Old Branch QR|OLD-TIN|stale\.example\.com/);
});

test("offline receipts render branch-scoped sale data without external assets", function () {
  const renderer = loadReceiptRendererWithRealQr();
  const branchSettings = {
    receiptProfiles: {
      "3": { storeName: "North Branch", headerText: "North Receipt" },
      "8": { storeName: "South Branch", headerText: "South Receipt" }
    },
    storeProfiles: {
      "3": { taxType: "VAT", taxRate: "12", tinNumber: "NORTH-TIN" },
      "8": { taxType: "Non-VAT", taxRate: "0", tinNumber: "SOUTH-TIN" }
    }
  };
  const sale = {
    id: "offline-client-000000000001",
    receiptNumber: "INV-OFFLINE-000000000001",
    branchId: 3,
    branchName: "North Branch",
    cashierName: "Offline Cashier",
    completedAt: "2026-10-25T21:00:00.000Z",
    paymentMethod: "cash",
    amountReceived: 30,
    totalAmount: 25,
    discountAmount: 0,
    items: [{
      product: { id: 15, name: "Sample Item", price: 25 },
      quantity: 1
    }]
  };
  const northReceipt = renderer.generateReceiptHTML(sale, { receiptConfiguration: branchSettings });
  const southReceipt = renderer.generateReceiptHTML(Object.assign({}, sale, {
    id: "offline-client-000000000002",
    receiptNumber: "INV-OFFLINE-000000000002",
    branchId: 8,
    branchName: "South Branch"
  }), { receiptConfiguration: branchSettings });

  assert.match(northReceipt, /North Receipt/);
  assert.match(northReceipt, /INV-OFFLINE-000000000001/);
  assert.match(northReceipt, /2026/);
  assert.match(northReceipt, /Offline Cashier/);
  assert.match(northReceipt, /Sample Item/);
  assert.match(northReceipt, /VAT 12%/);
  assert.match(northReceipt, /Cash/);
  assert.match(northReceipt, /25\.00/);
  assert.doesNotMatch(northReceipt, /South Branch|SOUTH-TIN/);

  assert.match(southReceipt, /South Receipt/);
  assert.match(southReceipt, /INV-OFFLINE-000000000002/);
  assert.doesNotMatch(southReceipt, /North Receipt|NORTH-TIN|VAT 12%/);
  assert.doesNotMatch(northReceipt, /src=["']\/assets\//);
});

test("pending offline receipts print a clearly labeled temporary reference instead of Pending sync", function () {
  const renderer = loadReceiptRenderer();
  const pendingSale = {
    id: "offline-client-000000000001",
    clientTransactionId: "offline-client-000000000001",
    temporaryOfflineReference: "OFF-261026-183M7NJ",
    receiptNumber: "Pending sync",
    syncStatus: "pending_sync",
    paymentMethod: "cash",
    totalAmount: 18,
    items: [{ name: "Coke", quantity: 1, unitPrice: 18, lineTotal: 18 }]
  };

  const pendingHtml = renderer.generateReceiptHTML(pendingSale);
  const syncedHtml = renderer.generateReceiptHTML(Object.assign({}, pendingSale, {
    receiptNumber: "POS-261026-000042",
    syncStatus: "synced"
  }));

  assert.match(pendingHtml, /Temporary Ref/);
  assert.match(pendingHtml, /OFF-261026-183M7NJ/);
  assert.doesNotMatch(pendingHtml, /Pending sync/);
  assert.match(syncedHtml, /Receipt #/);
  assert.match(syncedHtml, /POS-261026-000042/);
});

test("backend branch configuration flows into separate printable receipts", async function () {
  const databasePath = require.resolve("../backend/config/database");
  const configurationPath = require.resolve("../backend/services/storeConfigurationService");
  const productServicePath = require.resolve("../backend/services/productService");
  const previousDatabase = require.cache[databasePath];
  const previousConfiguration = require.cache[configurationPath];
  const previousProductService = require.cache[productServicePath];
  const databasePool = {
    async execute(sql) {
      assert.match(sql, /SELECT id, name, address, city, province, postal_code, country FROM stores/);
      return [[
        { id: 7, name: "Branch A" },
        { id: 8, name: "Branch B" }
      ]];
    }
  };
  let savedSettings = {
    receiptProfile: { headerText: "Legacy Global Header", footerMessage: "Legacy Global Footer" },
    taxType: "VAT",
    taxRate: "99",
    receiptProfiles: {
      "7": {
        storeName: "Branch A",
        headerText: "Branch A Header",
        thankYouMessage: "Branch A Thanks",
        footerMessage: "Branch A Footer",
        returnPolicyText: "Branch A Policy",
        showTinOnReceipt: true,
        showVatBreakdown: true,
        showCashierName: true,
        showLoyaltyPoints: false
      },
      "8": {
        storeName: "Branch B",
        headerText: "Branch B Header",
        thankYouMessage: "Branch B Thanks",
        footerMessage: "Branch B Footer",
        returnPolicyText: "Branch B Policy",
        showTinOnReceipt: false,
        showVatBreakdown: false,
        showCashierName: false,
        showLoyaltyPoints: true
      }
    },
    storeProfiles: {
      "7": { taxType: "VAT", taxRate: "12", tinNumber: "A-TIN", taxStatus: "Registered" },
      "8": { taxType: "Non-VAT", taxRate: "0", tinNumber: "B-TIN", taxStatus: "Registered" }
    }
  };
  require.cache[databasePath] = {
    id: databasePath, filename: databasePath, loaded: true, exports: databasePool, children: [], paths: []
  };
  require.cache[configurationPath] = {
    id: configurationPath,
    filename: configurationPath,
    loaded: true,
    exports: {
      async getStoreConfiguration(section) {
        return {
          settings: section === "tax-info"
            ? savedSettings
            : { businessName: "Sakamoto Test", mainOfficeAddress: "Test Address" }
        };
      }
    },
    children: [],
    paths: []
  };
  delete require.cache[productServicePath];

  try {
    const { cashierReceiptConfiguration } = require("../backend/services/productService");
    const renderer = loadReceiptRenderer();
    const [branchAConfig, branchBConfig] = await Promise.all([
      cashierReceiptConfiguration(7),
      cashierReceiptConfiguration(8)
    ]);
    const commonTransaction = {
      receiptNumber: "OR-BRANCH-END-TO-END",
      cashierName: "Test Cashier",
      totalAmount: 112,
      loyaltyPoints: 6,
      items: []
    };
    const branchAHtml = renderer.generateReceiptHTML(
      Object.assign({}, commonTransaction, { storeId: branchAConfig.storeId }),
      { receiptConfiguration: renderer.mergeReceiptConfigurationForStore({}, branchAConfig.storeId, branchAConfig.receiptProfile, branchAConfig.taxProfile) }
    );
    const branchBHtml = renderer.generateReceiptHTML(
      Object.assign({}, commonTransaction, { storeId: branchBConfig.storeId }),
      { receiptConfiguration: renderer.mergeReceiptConfigurationForStore({}, branchBConfig.storeId, branchBConfig.receiptProfile, branchBConfig.taxProfile) }
    );

    assert.match(branchAHtml, /Branch A Header/);
    assert.match(branchAHtml, /Branch A Thanks/);
    assert.match(branchAHtml, /Branch A Footer/);
    assert.match(branchAHtml, /Branch A Policy/);
    assert.match(branchAHtml, /TIN: A-TIN/);
    assert.match(branchAHtml, /VAT 12%/);
    assert.match(branchAHtml, /Test Cashier/);
    assert.doesNotMatch(branchAHtml, /Branch B Header|Legacy Global|GLOBAL-TIN/);

    assert.match(branchBHtml, /Branch B Header/);
    assert.match(branchBHtml, /Branch B Thanks/);
    assert.match(branchBHtml, /Branch B Footer/);
    assert.match(branchBHtml, /Branch B Policy/);
    assert.match(branchBHtml, /Loyalty Points/);
    assert.doesNotMatch(branchBHtml, /Branch A Header|Legacy Global|B-TIN|VAT 12%|Test Cashier/);

    savedSettings = {
      taxType: "VAT",
      taxRate: "12",
      tinNumber: "LEGACY-TIN",
      taxStatus: "Registered",
      receiptProfile: {
        storeName: "Legacy Business Name",
        businessName: "Legacy Business Name",
        headerText: "Legacy Migrated Header",
        thankYouMessage: "Legacy Migrated Thanks",
        footerMessage: "Legacy Migrated Footer",
        returnPolicyText: "Legacy Migrated Policy",
        showTinOnReceipt: true,
        showVatBreakdown: true,
        showCashierName: true,
        showLoyaltyPoints: false
      },
      receiptProfiles: {
        "8": {
          storeName: "Branch B",
          headerText: "Branch B Stored Header",
          thankYouMessage: "Branch B Stored Thanks",
          footerMessage: "Branch B Stored Footer",
          returnPolicyText: "Branch B Stored Policy",
          showTinOnReceipt: false,
          showVatBreakdown: false,
          showCashierName: false,
          showLoyaltyPoints: true
        }
      },
      storeProfiles: {
        "8": { taxType: "Non-VAT", taxRate: "0", tinNumber: "B-TIN", taxStatus: "Registered" }
      }
    };
    const migratedBranchAConfig = await cashierReceiptConfiguration(7);
    const migratedBranchBConfig = await cashierReceiptConfiguration(8);
    const migratedBranchAHtml = renderer.generateReceiptHTML(
      Object.assign({}, commonTransaction, { storeId: 7 }),
      { receiptConfiguration: renderer.mergeReceiptConfigurationForStore({}, 7, migratedBranchAConfig.receiptProfile, migratedBranchAConfig.taxProfile) }
    );
    const migratedBranchBHtml = renderer.generateReceiptHTML(
      Object.assign({}, commonTransaction, { storeId: 8 }),
      { receiptConfiguration: renderer.mergeReceiptConfigurationForStore({}, 8, migratedBranchBConfig.receiptProfile, migratedBranchBConfig.taxProfile) }
    );
    assert.match(migratedBranchAHtml, /Legacy Migrated Header/);
    assert.match(migratedBranchAHtml, /Legacy Migrated Thanks/);
    assert.match(migratedBranchAHtml, /Legacy Migrated Footer/);
    assert.match(migratedBranchAHtml, /Legacy Migrated Policy/);
    assert.match(migratedBranchAHtml, /TIN: LEGACY-TIN/);
    assert.match(migratedBranchAHtml, /VAT 12%/);
    assert.doesNotMatch(migratedBranchAHtml, /Branch B Header/);
    assert.match(migratedBranchBHtml, /Branch B Stored Header/);
    assert.match(migratedBranchBHtml, /Branch B Stored Thanks/);
    assert.match(migratedBranchBHtml, /Branch B Stored Footer/);
    assert.match(migratedBranchBHtml, /Branch B Stored Policy/);
    assert.doesNotMatch(migratedBranchBHtml, /Legacy Migrated Header|Legacy Migrated Thanks|Legacy Migrated Footer|LEGACY-TIN|VAT 12%/);
  } finally {
    delete require.cache[productServicePath];
    if (previousProductService) require.cache[productServicePath] = previousProductService;
    if (previousDatabase) require.cache[databasePath] = previousDatabase;
    else delete require.cache[databasePath];
    if (previousConfiguration) require.cache[configurationPath] = previousConfiguration;
    else delete require.cache[configurationPath];
  }
});

test("partial-refund VAT breakdown is calculated from the remaining transaction total", function () {
  const renderer = loadReceiptRenderer();
  const receiptConfiguration = renderer.mergeReceiptConfigurationForStore({}, 7, {
    showVatBreakdown: true
  }, {
    taxType: "VAT",
    taxRate: "12",
    taxStatus: "Registered"
  });
  const html = renderer.generateReceiptHTML({
    storeId: 7,
    receiptNumber: "OR-PARTIAL-REFUND-VAT",
    totalAmount: 112,
    refundAmount: 56,
    remainingAmount: 56,
    items: []
  }, { receiptConfiguration });

  assert.match(html, /VAT 12%<\/span><strong>₱6\.00/);
});

test("receipt configuration API reads bypass browser and intermediary caches", function () {
  const api = read("assets/js/api.js");
  const storeConfigurationApi = read("backend/api/shared/storeConfigurationApi.js");
  const cashierRoutes = read("backend/routes/cashierRoutes.js");
  const serviceWorker = read("pwa/service-worker.js");

  assert.match(api, /getStoreConfiguration\(section\)[\s\S]*cache: "no-store"/);
  assert.match(api, /getReceiptConfiguration\(storeId\)[\s\S]*cache: "no-store"/);
  assert.match(storeConfigurationApi, /router\.get\("\/:section"[\s\S]*Cache-Control[\s\S]*no-store/);
  assert.match(cashierRoutes, /router\.get\("\/receipt-configuration"[\s\S]*Cache-Control[\s\S]*no-store/);
  assert.match(serviceWorker, /"\/api\/shared\/store-configuration"/);
  const productService = read("backend/services/productService.js");
  assert.match(productService, /settings\.receiptProfiles\[key\]/);
  assert.match(productService, /legacyConfigurationTargetStore\(stores, settings\.receiptProfile\)/);
  assert.match(productService, /Number\(store\.id\) === Number\(legacyReceiptTarget\.id\)/);
});

test("cashier receipt printing fetches the same current branch configuration as Receipt & Tax Settings", function () {
  const reprintModule = read("views/cashier/assets/cashier-receipts.js");
  const dashboard = read("views/cashier/dashboard.html");
  const receiptsPage = read("views/cashier/receipts.html");

  assert.doesNotMatch(reprintModule, /REPRINT - Duplicate Copy/);
  assert.doesNotMatch(reprintModule, /if \(state\.receiptConfigurations\[key\]\) return/);
  assert.match(reprintModule, /await window\.SakamotoApi\.getStoreConfiguration\("tax-info"\)/);
  assert.match(reprintModule, /settings\.receiptProfiles \|\| settings\.branchReceiptProfiles/);
  assert.match(reprintModule, /settings\.storeProfiles \|\| settings\.branchProfiles/);
  assert.match(reprintModule, /return state\.receiptConfigurations\[key\]/);
  assert.doesNotMatch(reprintModule, /receiptProfile = receipt && \(receipt\.receiptProfile/);
  assert.match(reprintModule, /SakamotoReceiptRenderer\.generateReceiptHTML\(receipt/);
  assert.match(dashboard, /await window\.SakamotoApi\.getStoreConfiguration\("tax-info"\)/);
  assert.match(dashboard, /receiptProfiles\[branchKey\]/);
  assert.match(dashboard, /taxProfiles\[branchKey\]/);
  assert.match(dashboard, /await window\.SakamotoApi\.getReceiptDetail\(receiptIdentifier\)/);
  assert.match(dashboard, /sale = result\.receipt/);
  assert.doesNotMatch(dashboard, /receiptSettingsAvailableForSale/);
  assert.match(
    receiptsPage,
    /qrcode-generator\.js[\s\S]*receipt-qr\.js[\s\S]*receipt-renderer\.js[\s\S]*cashier-receipts\.js/,
    "cashier reprints must load the QR generator before the receipt renderer"
  );
});

test("cashier initial print and reprint render the same saved transaction with branch settings", function () {
  const dashboard = read("views/cashier/dashboard.html");
  const reprintModule = read("views/cashier/assets/cashier-receipts.js");
  const initialPrint = dashboard.match(/async function printLastReceipt\(\)[\s\S]*?\n    function receiptPrintHtml/);
  const reprint = reprintModule.match(/async function reprintSelectedReceipt\(button\)[\s\S]*?\n  async function openRefundAuthorization/);
  const renderer = loadReceiptRenderer();
  const receiptProfile = {
    storeName: "Configured Branch",
    businessName: "Configured Store",
    address: "22 Sample Road",
    headerText: "Configured Receipt Header",
    footerMessage: "Configured footer",
    showVatBreakdown: true
  };
  const taxProfile = {
    taxType: "VAT",
    taxRate: "12",
    tinNumber: "123-456-789",
    taxStatus: "Registered"
  };
  const savedReceipt = {
    id: 321,
    storeId: 7,
    branchId: 7,
    branchName: "Persisted Branch Name",
    receiptNumber: "POS-261026-000321",
    dateTime: "2026-10-26T09:30:00+08:00",
    cashierName: "Saved Cashier",
    paymentMethod: "Card",
    paymentProvider: "Visa",
    amountReceived: 100,
    changeAmount: 0,
    totalAmount: 100,
    items: [{ name: "Saved Item", quantity: 1, unitPrice: 100, lineTotal: 100 }]
  };
  const receiptConfiguration = {
    receiptProfiles: { [savedReceipt.storeId]: receiptProfile },
    storeProfiles: { [savedReceipt.storeId]: taxProfile }
  };
  const initialHtml = renderer.generateReceiptHTML(savedReceipt, {
    receiptConfiguration,
    title: savedReceipt.receiptNumber
  });
  const reprintHtml = renderer.generateReceiptHTML(savedReceipt, {
    receiptConfiguration,
    title: savedReceipt.receiptNumber + " Reprint"
  });

  assert.ok(initialPrint, "initial printing should have a dedicated print flow");
  assert.ok(reprint, "reprinting should have a dedicated print flow");
  assert.match(initialPrint[0], /getReceiptDetail\(receiptIdentifier\)/);
  assert.match(initialPrint[0], /await loadReceiptConfiguration\(branchId\)/);
  assert.match(initialPrint[0], /receiptPrintHtml\(sale\)/);
  assert.match(reprint[0], /refreshSelectedReceipt\(receiptIdentifier\(receipt\)\)/);
  assert.match(reprint[0], /receiptConfigurationFor\(receipt\)/);
  assert.match(reprint[0], /SakamotoReceiptRenderer\.generateReceiptHTML\(receipt/);
  assert.equal(receiptSection(initialHtml), receiptSection(reprintHtml));
  assert.equal(receiptPaperCss(initialHtml), receiptPaperCss(reprintHtml));
  for (const value of [
    "Configured Branch",
    "Configured Store",
    "Configured Receipt Header",
    "Configured footer",
    "123-456-789",
    "Saved Cashier",
    "POS-261026-000321",
    "Saved Item"
  ]) {
    assert.ok(initialHtml.includes(value), "initial print should include " + value);
    assert.ok(reprintHtml.includes(value), "reprint should include " + value);
  }
});

test("cashier receipt settings are cached per branch and printing does not fetch while offline", function () {
  const dashboard = read("views/cashier/dashboard.html");
  const loader = dashboard.match(/async function loadReceiptConfiguration\(branchId\)[\s\S]*?\n    async function loadStoreSecuritySettings/);

  assert.ok(loader, "receipt configuration loader should be present");
  assert.match(dashboard, /sakamoto\.cashier\.receiptConfiguration\./);
  assert.match(loader[0], /if \(!navigator\.onLine\)[\s\S]*readCachedReceiptConfiguration\(branchKey\)/);
  assert.ok(
    loader[0].indexOf('if (!navigator.onLine)') < loader[0].indexOf('getStoreConfiguration("tax-info")'),
    "offline printing should resolve cached settings before reaching the branch settings API"
  );
  assert.match(dashboard, /writeCachedReceiptConfiguration\(branchKey, receiptProfile, taxProfile\)/);
  assert.match(dashboard, /No cached receipt settings exist for this branch/);
  assert.doesNotMatch(loader[0], /receiptSettingsAvailableForBranch/);
  assert.doesNotMatch(loader[0], /Using cached branch receipt settings after settings request failed/);
  assert.match(dashboard, /String\(cached\.branchId\) !== branchKey/);
  assert.doesNotMatch(dashboard, /data-reprint-offline-receipt|reprintLatestOfflineReceipt/);
  assert.match(dashboard, /listSales\(user\.id, branchId, registerId\)/);
  assert.match(dashboard, /completedAt: new Date\(\)\.toISOString\(\)/);
  assert.doesNotMatch(dashboard, /if \(!receiptSettingsAvailableForSale\(sale\)\)/);
});

test("POS, cashier reprints, and report receipts use the shared current renderer", function () {
  const paths = [
    "views/cashier/dashboard.html",
    "views/cashier/receipts.html",
    "views/owner/reports/receipts.html",
    "views/manager/reports/Receipts.html",
    "views/owner/store/tax-information.html",
    "views/manager/store/tax-information.html"
  ];
  const rendererVersion = "offline-reference-4";

  for (const relativePath of paths) {
    assert.match(
      read(relativePath),
      new RegExp('receipt-renderer\\.js\\?v=' + rendererVersion),
      relativePath + " should load the current renderer cache version"
    );
  }

  assert.match(read("views/cashier/dashboard.html"), /SakamotoReceiptRenderer\.generateReceiptHTML\(sale/);
  assert.doesNotMatch(read("views/cashier/dashboard.html"), /sampleReceiptTransaction|Sample Cashier/);
  assert.match(read("views/cashier/dashboard.html"), /receiptConfiguration,\s*title: sale\.receiptNumber/);
  assert.match(read("views/cashier/dashboard.html"), /mergeReceiptConfigurationForStore\(\s*\{\}/);
  assert.doesNotMatch(read("views/cashier/dashboard.html"), /sale && \(sale\.receiptProfile \|\| sale\.receipt_profile \|\| sale\.taxProfile \|\| sale\.tax_profile\)/);
  assert.match(read("views/cashier/dashboard.html"), /sale && \(sale\.branchId \|\| sale\.storeId \|\| sale\.store_id \|\| sale\.branch_id\)/);
  assert.match(read("views/cashier/assets/cashier-receipts.js"), /SakamotoReceiptRenderer\.generateReceiptHTML\(receipt/);
  assert.doesNotMatch(read("views/cashier/assets/cashier-receipts.js"), /sampleReceiptTransaction|Sample Cashier/);
  assert.match(read("assets/js/receipts-report.js"), /SakamotoReceiptRenderer\.generateReceiptHTML\(receipt/);
  assert.doesNotMatch(read("assets/js/receipts-report.js"), /sampleReceiptTransaction|Sample Cashier/);
  assert.match(read("assets/js/owner-store-module.js"), /generateReceiptPreviewMarkup/);
});

test("Receipt Setup only caches values after the database save succeeds", function () {
  const storeModule = read("assets/js/owner-store-module.js");
  const saveFunction = storeModule.match(/async function saveSettings[\s\S]*?\n  }/);

  assert.ok(saveFunction, "saveSettings should be present");
  assert.match(saveFunction[0], /await window\.SakamotoApi\.saveStoreConfiguration/);
  assert.ok(
    saveFunction[0].indexOf("await window.SakamotoApi.saveStoreConfiguration") < saveFunction[0].indexOf("saveJson(key, saved)"),
    "database persistence must finish before the browser cache is updated"
  );
  assert.match(saveFunction[0], /validateSavedSettings\(saved\)/);
  assert.ok(
    saveFunction[0].indexOf("validateSavedSettings(saved)") < saveFunction[0].indexOf("saveJson(key, saved)"),
    "the returned branch values must be verified before the browser cache or success state is updated"
  );
  assert.match(storeModule, /profilesMatch\([\s\S]*taxProfileForStore\(persistedSettings, branchId\)/);
  assert.match(storeModule, /profilesMatch\([\s\S]*receiptProfileForStore\(persistedSettings, branchId/);
  assert.match(storeModule, /settings = normalizeTaxSettings\(savedSettings\);[\s\S]*setSettingsStatus\("Saved for/);
  assert.match(storeModule, /catch \(error\) \{[\s\S]*setSettingsStatus\("Save failed:/);
});

test("Receipt Setup does not treat cached or default values as saved when the server load fails", function () {
  const storeModule = read("assets/js/owner-store-module.js");

  assert.match(storeModule, /if \(key === TAX_INFO_KEY\) throw error/);
  assert.match(storeModule, /Unable to load saved settings\. Sign in and reload before editing or saving receipt settings\./);
  assert.match(storeModule, /settingsLoaded = !settingsLoadError/);
  assert.match(storeModule, /if \(!settingsLoaded \|\| savingSettings\) return/);
  assert.match(storeModule, /Save failed:[\s\S]*The preview has not been applied to checkout receipts\./);
  assert.match(storeModule, /Unsaved changes\. Save Receipt & Tax Settings to apply this preview to new checkout receipts\./);
});
