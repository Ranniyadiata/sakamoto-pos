(function () {
  const chartIcon = '<svg viewBox="0 0 24 24"><path d="M4 19V5"></path><path d="M4 19h16"></path><path d="M8 16v-5"></path><path d="M12 16V8"></path><path d="M16 16v-3"></path></svg>';
  const productIcon = '<svg viewBox="0 0 24 24"><path d="M20 7 12 3 4 7l8 4 8-4z"></path><path d="M4 7v10l8 4 8-4V7"></path><path d="M12 11v10"></path></svg>';
  const inventoryIcon = '<svg viewBox="0 0 24 24"><path d="M3 7h18"></path><path d="M5 7l1 13h12l1-13"></path><path d="M9 7V4h6v3"></path><path d="M9 12h6"></path></svg>';
  const purchasingIcon = '<svg viewBox="0 0 24 24"><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h8.8a2 2 0 0 0 1.9-1.4L22 8H6"></path><circle cx="10" cy="21" r="1"></circle><circle cx="18" cy="21" r="1"></circle></svg>';
  const peopleIcon = '<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path><path d="M22 21v-2a4 4 0 0 0-3-3.87"></path></svg>';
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
    role: "manager",
    prefix: "manager",
    titleFallback: "Manager",
    blankRoutes: ["inventory-management/purchase-order-receiving.html"],
    brandHref: "reports/Sales-summary.html",
    brandSubtitle: "Manager Workspace",
    extraPageClass: "owner-page",
    permissionsKey: "sakamotoManagerPermissions",
    defaultPermissions: {
      reports: true,
      product: true,
      inventory: true,
      cashierList: true,
      store: true
    },
    storeFilterPages: [
      "reports/sales-summary.html",
      "reports/sale-by-item.html",
      "reports/sales-by-category.html",
      "reports/sales-by-employee.html",
      "reports/receipts.html",
      "reports/discount.html",
      "reports/taxes.html",
      "product/redeemable-items.html",
      "product/item-redeem.html",
      "inventory-management/inventory-alerts.html"
    ],
    hideUserProfilePaths: [
      "product/add-items/add-items.html",
      "product/add-items/add-promo.html",
      "product/barcode-creation.html",
      "inventory-management/add-purchase-order.html",
      "inventory-management/purchase-order-details.html",
      "inventory-management/purchase-order-receiving.html",
      "purchasing/return-details.html",
      "purchasing/return-receiving.html",
      "inventory-management/add-transfer-order.html",
      "inventory-management/transfer-receiving.html",
      "inventory-management/request-transfer-items.html",
      "inventory-management/request-transfer-items-v2.html",
      "inventory-management/request-transfer-items-v3.html",
      "inventory-management/add-stock-adjustment.html",
      "inventory-management/add-inventory-count.html",
      "inventory-management/inventory-valuation-details.html"
    ],
    navItems: [
      {
        label: "Analytics & Reports",
        permission: "reports",
        icon: chartIcon,
        children: [
          ["Sales Summary", "reports/Sales-summary.html"],
          ["Sales by Item", "reports/Sale-by-item.html"],
          ["Sales by Category", "reports/Sales-by-category.html"],
          ["Sales by Cashier", "reports/Sales-by-employee.html"],
          ["Receipts & Refunds", "reports/Receipts.html"],
          ["Redeem Items", "reports/Redeem-items.html"],
          ["Discounts", "reports/Discount.html"],
          ["Taxes", "reports/Taxes.html"],
          ["Voided Items", "reports/Voided-items.html"],
          ["Voided Sales", "reports/Voided-sales.html"]
        ]
      },
      {
        label: "Product",
        permission: "product",
        icon: productIcon,
        children: [
          ["Item List", "product/Item-list.html"],
          ...(!hasAllBranchAccess ? [["Other Branch Stock", "product/other-branch-stock.html"]] : []),
          ["Categories", "product/categories.html"],
          ["Barcode Generator", "product/Barcode-management.html"],
          ["Discounts", "product/Discounts.html"],
          ["Redeemable Items", "product/redeemable-items.html"]
        ]
      },
      {
        label: "Purchasing",
        permission: "inventory",
        icon: purchasingIcon,
        children: [
          ["Supplier Orders", "inventory-management/purchase-order.html", "purchase_orders"],
          ["Local Purchases", "purchasing/manual-purchase-history.html"],
          ["Returns & Claims", "purchasing/returns-and-claims.html"]
        ]
      },
      {
        label: "Inventory Management",
        permission: "inventory",
        icon: inventoryIcon,
        children: [
          ["Transfer Requests", "inventory-management/transfer-requests.html", "transfer_requests"],
          ["Transfer Items", "inventory-management/transfer-items.html", "transfer_items"],
          ["Stock Adjustments", "inventory-management/stock-adjustments.html"],
          ["Inventory Counts", "inventory-management/Inventory-counts.html", "inventory_counts"],
          ["Suppliers", "inventory-management/suppliers.html"],
          ["Inventory History", "inventory-management/Inventory-History.html"],
          ["Inventory Valuation", "inventory-management/Inventory-valuation.html"],
          ["Inventory Alerts", "inventory-management/inventory-alerts.html", "inventory_alerts"]
        ]
      },
      { label: "Cashier List", permission: "cashierList", icon: peopleIcon, href: "cashier list/cashier.html" },
      {
        label: "Branch",
        permission: "store",
        icon: storeIcon,
        children: [
          ["Receipt & Tax Settings", "store/tax-information.html"],
          ["Branch Management", "store/branch-management.html"],
          ["Loyalty Settings", "store/loyalty-settings.html"],
          ["Settings", "store/settings.html"]
        ]
      }
    ],
    activePathAliases: {
      "product/Item-list.html": ["product/add-items/add-items.html"],
      "product/categories.html": ["product/add-items/add-categories.html"],
      "product/Barcode-management.html": ["product/barcode-creation.html"],
      "product/Discounts.html": ["product/add-items/add-discount.html"],
      "product/redeemable-items.html": ["product/Item-redeem.html"],
      "inventory-management/purchase-order.html": [
        "inventory-management/add-purchase-order.html",
        "inventory-management/purchase-order-details.html",
        "inventory-management/purchase-order-receiving.html"
      ],
      "purchasing/returns-and-claims.html": [
        "purchasing/create-return.html",
        "purchasing/return-details.html",
        "purchasing/return-receiving.html",
        "inventory-management/returns-and-claims.html"
      ],
      "purchasing/manual-purchase-history.html": [
        "purchasing/manual-purchases.html",
        "purchasing/manual-purchase-create-list.html",
        "purchasing/manual-purchase-list-details.html",
        "inventory-management/manual-purchase-history.html",
        "inventory-management/manual-purchases.html"
      ],
      "inventory-management/transfer-requests.html": ["inventory-management/request-transfer-items.html", "inventory-management/request-transfer-items-v2.html", "inventory-management/request-transfer-items-v3.html"],
      "inventory-management/transfer-items.html": ["inventory-management/add-transfer-order.html", "inventory-management/transfer-receiving.html"],
      "inventory-management/stock-adjustments.html": ["inventory-management/add-stock-adjustment.html", "inventory-management/stock-adjustment-details.html"],
      "inventory-management/Inventory-counts.html": [
        "inventory-management/add-inventory-count.html",
        "inventory-management/inventory-counting.html",
        "inventory-management/inventory-count-details.html"
      ],
      "inventory-management/Inventory-valuation.html": ["inventory-management/inventory-valuation-details.html"],
      "store/branch-management.html": ["store/branch.html"]
    },
    fallbackCopy: {
      "Inventory Alerts": ["No inventory alerts yet.", "Near-expiry, expired, and damaged stock items will appear here when alert monitoring is set up."]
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
    script.src = new URL("../../../assets/js/role-workspace.js?v=global-store-filter-lifecycle-3&owner-chat-load-20261129-1&manager-rag-chat-20261129-1", document.currentScript.src).href;
    script.onload = start;
    document.head.appendChild(script);
  }
})();
