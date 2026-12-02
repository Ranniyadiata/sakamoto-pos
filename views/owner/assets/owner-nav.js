(function () {
  const chartIcon = '<svg viewBox="0 0 24 24"><path d="M4 19V5"></path><path d="M4 19h16"></path><path d="M8 16v-5"></path><path d="M12 16V8"></path><path d="M16 16v-3"></path></svg>';
  const productIcon = '<svg viewBox="0 0 24 24"><path d="M20 7 12 3 4 7l8 4 8-4z"></path><path d="M4 7v10l8 4 8-4V7"></path><path d="M12 11v10"></path></svg>';
  const inventoryIcon = '<svg viewBox="0 0 24 24"><path d="M3 7h18"></path><path d="M5 7l1 13h12l1-13"></path><path d="M9 7V4h6v3"></path><path d="M9 12h6"></path></svg>';
  const purchasingIcon = '<svg viewBox="0 0 24 24"><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h8.8a2 2 0 0 0 1.9-1.4L22 8H6"></path><circle cx="10" cy="21" r="1"></circle><circle cx="18" cy="21" r="1"></circle></svg>';
  const peopleIcon = '<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path><path d="M22 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>';
  const customerIcon = '<svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path></svg>';
  const storeIcon = '<svg viewBox="0 0 24 24"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path><path d="M9 20v-6h6v6"></path></svg>';
  const currentUser = readCurrentUser();
  const hasAllBranchAccess = [
    currentUser.availableAllStores,
    currentUser.available_all_branches,
    currentUser.allBranchAccess,
    currentUser.all_branch_access
  ].some(function (grant) {
    return grant === true || grant === 1 ||
      String(grant || "").toLowerCase() === "true" || String(grant || "") === "1";
  });

  const config = {
    role: "owner",
    prefix: "owner",
    titleFallback: "Owner",
    blankRoutes: ["inventory/purchase-order-receiving.html"],
    brandHref: "reports/sales-summary.html",
    brandSubtitle: "Owner Workspace",
    clearSeedData: true,
    storeFilterPages: [
      "reports/sales-summary.html",
      "reports/sales-by-item.html",
      "reports/sales-by-category.html",
      "reports/sales-by-employee.html",
      "reports/receipts.html",
      "reports/redeem-items.html",
      "reports/discounts.html",
      "reports/taxes.html",
      "product/redeemable-items.html",
      "product/item-redeem-selection.html",
      "inventory/inventory-alerts.html"
    ],
    hideUserProfilePaths: [
      "product/add-items/add-items.html",
      "product/add-items/add-promo.html",
      "product/barcode-creation.html",
      "reports/receiving-report-details.html",
      "inventory/add-purchase-order.html",
      "inventory/purchase-order-details.html",
      "inventory/purchase-order-receiving.html",
      "purchasing/return-details.html",
      "purchasing/return-receiving.html",
      "inventory/add-transfer-order.html",
      "inventory/transfer-receiving.html",
      "inventory/request-transfer-items.html",
      "inventory/request-transfer-items-v2.html",
      "inventory/request-transfer-items-v3.html",
      "inventory/add-stock-adjustment.html",
      "inventory/add-inventory-count.html",
      "inventory/inventory-count-details.html"
    ],
    navItems: [
      {
        label: "Analytics & Reports",
        icon: chartIcon,
        children: [
          ["Sales Summary", "reports/sales-summary.html"],
          ["Sales by Payment Type", "reports/sales-by-payment-type.html"],
          ["Sales by Item", "reports/sales-by-item.html"],
          ["Sales by Category", "reports/sales-by-category.html"],
          ["Sales by Cashier", "reports/sales-by-employee.html"],
          ["Receipts & Refunds", "reports/receipts.html"],
          ["Receiving Reports", "reports/receiving-reports.html"],
          ["Redeem Items", "reports/redeem-items.html"],
          ["Discounts", "reports/discounts.html"],
          ["Taxes", "reports/taxes.html"],
          ["Voided Items", "reports/voided-items.html"],
          ["Voided Sales", "reports/voided-sales.html"]
        ]
      },
      {
        label: "Product",
        icon: productIcon,
        children: [
          ["Item List", "product/item-list.html"],
          ...(!hasAllBranchAccess ? [["Other Branch Stock", "product/other-branch-stock.html"]] : []),
          ["Categories", "product/categories.html"],
          ["Barcode Generator", "product/barcode.html"],
          ["Discounts", "product/discount.html"],
          ["Redeemable Items", "product/redeemable-items.html"]
        ]
      },
      {
        label: "Purchasing",
        icon: purchasingIcon,
        children: [
          ["Purchase Orders", "inventory/purchase-orders.html", "purchase_orders"],
          ["Manual Purchases", "purchasing/manual-purchase-history.html"],
          ["Returns & Claims", "purchasing/returns-and-claims.html"]
        ]
      },
      {
        label: "Inventory Management",
        icon: inventoryIcon,
        children: [
          ["Transfer Requests", "inventory/transfer-requests.html", "transfer_requests"],
          ["Transfer Items", "inventory/transfer-items.html", "transfer_items"],
          ["Stock Adjustments", "inventory/stock-adjustments.html"],
          ["Inventory Counts", "inventory/inventory-counts.html", "inventory_counts"],
          ["Suppliers", "inventory/suppliers.html"],
          ["Inventory History", "inventory/inventory-history.html"],
          ["Inventory Valuation", "inventory/inventory-valuation.html"],
          ["Inventory Alerts", "inventory/inventory-alerts.html", "inventory_alerts"]
        ]
      },
      { label: "Employee", icon: peopleIcon, href: "employees/employess.html" },
      { label: "Customer List", icon: customerIcon, href: "customers/customer.html" },
      {
        label: "Branch",
        icon: storeIcon,
        children: [
          ["Receipt & Tax Settings", "store/tax-information.html"],
          ["Branch Management", "store/branch-management.html"],
          ["Loyalty Settings", "store/loyalty-settings.html"],
          ["Activity Logs", "store/activity-logs.html"],
          ["Login History", "store/login-history.html"],
          ["Settings", "store/settings.html"]
        ]
      }
    ],
    activePathAliases: {
      "reports/receiving-reports.html": ["reports/receiving-report-details.html"],
      "product/item-list.html": ["product/add-items/add-items.html"],
      "product/categories.html": ["product/add-items/add-categories.html"],
      "product/barcode.html": ["product/barcode-creation.html"],
      "product/discount.html": ["product/add-items/add-discount.html"],
      "product/redeemable-items.html": ["product/item-redeem-selection.html"],
      "inventory/purchase-orders.html": [
        "inventory/add-purchase-order.html",
        "inventory/purchase-order-details.html",
        "inventory/purchase-order-receiving.html"
      ],
      "purchasing/returns-and-claims.html": [
        "purchasing/create-return.html",
        "purchasing/return-details.html",
        "purchasing/return-receiving.html",
        "inventory/returns-and-claims.html"
      ],
      "purchasing/manual-purchase-history.html": [
        "purchasing/manual-purchases.html",
        "purchasing/manual-purchase-create-list.html",
        "purchasing/manual-purchase-list-details.html",
        "inventory/manual-purchase-history.html",
        "inventory/manual-purchases.html"
      ],
      "inventory/transfer-requests.html": ["inventory/request-transfer-items.html", "inventory/request-transfer-items-v2.html", "inventory/request-transfer-items-v3.html"],
      "inventory/transfer-items.html": ["inventory/add-transfer-order.html", "inventory/transfer-receiving.html"],
      "inventory/stock-adjustments.html": ["inventory/add-stock-adjustment.html", "inventory/stock-adjustment-details.html"],
      "inventory/inventory-counts.html": [
        "inventory/add-inventory-count.html",
        "inventory/inventory-counting.html",
        "inventory/inventory-count-details.html"
      ],
      "inventory/inventory-valuation.html": ["inventory/inventory-valuation-details.html"],
      "customers/customer.html": ["customers/loyalty-history.html", "customers/point-adjustment.html"],
      "store/branch-management.html": ["store/branch.html"]
    },
    fallbackCopy: {
      Customers: ["No customers yet.", "Customer records will appear here after transactions are available."],
      Employee: ["No employees yet.", "Owner, manager, and cashier accounts will appear here."],
      "Inventory Counts": ["No inventory counts yet.", "Completed stock counts will appear here."],
      "Inventory History": ["No inventory history yet.", "Stock movement records will appear here."],
      "Inventory Valuation": ["No valuation data yet.", "Inventory value totals will appear here when stock data is available."],
      "Inventory Alerts": ["No inventory alerts yet.", "Near-expiry, expired, and damaged stock items will appear here when alert monitoring is set up."],
      Branch: ["Branch details are not available yet.", "Branch information will appear here once it has been set up."],
      Settings: ["Settings are not available yet.", "Configuration options will appear here once this section is set up."]
    }
  };

  function readCurrentUser() {
    try {
      return JSON.parse(window.localStorage.getItem("sakamotoUser") || window.sessionStorage.getItem("sakamotoUser") || "null") || {};
    } catch (error) {
      return {};
    }
  }

  function start() {
    window.SakamotoRoleWorkspace.init(config);
  }

  if (window.SakamotoRoleWorkspace) {
    start();
  } else {
    const script = document.createElement("script");
    script.src = new URL("../../../assets/js/role-workspace.js?v=global-store-filter-lifecycle-3&owner-chat-load-20261129-1", document.currentScript.src).href;
    script.onload = start;
    document.head.appendChild(script);
  }
})();
