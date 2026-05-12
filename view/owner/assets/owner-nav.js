(function () {
  const ownerRootMarker = "/view/owner/";
  const normalizedPath = window.location.pathname.replace(/\\/g, "/");
  const ownerRootIndex = normalizedPath.indexOf(ownerRootMarker);
  const ownerBasePath = ownerRootIndex >= 0
    ? normalizedPath.slice(0, ownerRootIndex + ownerRootMarker.length)
    : "";

  const navItems = [
    {
      label: "Reports",
      icon: '<svg viewBox="0 0 24 24"><path d="M4 19V5"></path><path d="M4 19h16"></path><path d="M8 16v-5"></path><path d="M12 16V8"></path><path d="M16 16v-3"></path></svg>',
      children: [
        ["Sales Summary", "reports/sales-summary.html"],
        ["Sales by Item", "reports/sales-by-item.html"],
        ["Sales by Category", "reports/sales-by-category.html"],
        ["Sales by Employee", "reports/sales-by-employee.html"],
        ["Sales by Payment Type", "reports/sales-by-payment-type.html"],
        ["Receipts", "reports/receipts.html"],
        ["Discounts", "reports/discounts.html"],
        ["Taxes", "reports/taxes.html"]
      ]
    },
    {
      label: "Product",
      icon: '<svg viewBox="0 0 24 24"><path d="M20 7 12 3 4 7l8 4 8-4z"></path><path d="M4 7v10l8 4 8-4V7"></path><path d="M12 11v10"></path></svg>',
      children: [
        ["Item List", "products/item-list.html"],
        ["Categories", "products/categories.html"],
        ["Discounts", "products/discounts.html"],
        ["Item Redeem", "products/redeem-items-selection.html"]
      ]
    },
    {
      label: "Inventory Management",
      icon: '<svg viewBox="0 0 24 24"><path d="M3 7h18"></path><path d="M5 7l1 13h12l1-13"></path><path d="M9 7V4h6v3"></path><path d="M9 12h6"></path></svg>',
      children: [
        ["Purchase Orders", "inventory/purchase-orders.html"],
        ["Transfer Items", "inventory/transfer-items.html"],
        ["Stock Adjustments", "inventory/stock-adjustments.html"],
        ["Inventory Counts", "inventory/inventory-counts.html"],
        ["Suppliers", "inventory/suppliers.html"],
        ["Inventory History", "inventory/inventory-history.html"],
        ["Inventory Valuation", "inventory/inventory-valuation.html"]
      ]
    },
    {
      label: "Employee",
      icon: '<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path><path d="M22 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>',
      children: [
        ["Manager", "employees/managers.html"],
        ["Cashier", "employees/cashiers.html"]
      ]
    },
    {
      label: "Customer",
      icon: '<svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"></path></svg>',
      href: "customers/index.html"
    },
    {
      label: "Store",
      icon: '<svg viewBox="0 0 24 24"><path d="M4 10h16l-1-5H5l-1 5z"></path><path d="M5 10v10h14V10"></path><path d="M9 20v-6h6v6"></path></svg>',
      href: "stores/index.html"
    },
    {
      label: "Settings",
      icon: '<svg viewBox="0 0 24 24"><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"></path><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .6 1.7 1.7 0 0 0-.4 1.1V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.6 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-.6-1 1.7 1.7 0 0 0-1.1-.4H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 8.6a1.7 1.7 0 0 0-.34-1.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-.6 1.7 1.7 0 0 0 .4-1.1V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15.4 4.6a1.7 1.7 0 0 0 1.88-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.18.38.49.69.88.88.22.11.47.16.72.16H21a2 2 0 1 1 0 4h-.09A1.7 1.7 0 0 0 19.4 15z"></path></svg>',
      href: "settings/index.html"
    }
  ];

  function linkFor(path) {
    return ownerBasePath + path;
  }

  function isActive(path) {
    return normalizedPath.endsWith(ownerRootMarker + path);
  }

  function renderItem(item) {
    if (item.children) {
      const hasActiveChild = item.children.some(function (child) {
        return isActive(child[1]);
      });
      const children = item.children.map(function (child) {
        const activeClass = isActive(child[1]) ? " active" : "";
        return '<a class="' + activeClass.trim() + '" href="' + linkFor(child[1]) + '">' + child[0] + "</a>";
      }).join("");

      return '' +
        '<div class="owner-nav-group' + (hasActiveChild ? " open" : "") + '">' +
          '<button class="owner-nav-toggle" type="button" aria-expanded="' + String(hasActiveChild) + '">' +
            '<span class="owner-icon">' + item.icon + "</span>" +
            item.label +
            '<span class="owner-arrow">›</span>' +
          "</button>" +
          '<div class="owner-submenu">' + children + "</div>" +
        "</div>";
    }

    const activeClass = isActive(item.href) ? " active" : "";
    return '' +
      '<div class="owner-nav-group">' +
        '<a class="owner-nav-link' + activeClass + '" href="' + linkFor(item.href) + '">' +
          '<span class="owner-icon">' + item.icon + "</span>" +
          item.label +
        "</a>" +
      "</div>";
  }

  function initOwnerLayout() {
    const app = document.querySelector("[data-owner-layout]");
    if (!app) return;

    app.innerHTML = '' +
      '<div class="owner-overlay" data-owner-close></div>' +
      '<div class="owner-layout">' +
        '<aside class="owner-sidebar" aria-label="Owner navigation">' +
          '<a class="owner-brand" href="' + linkFor("reports/sales-summary.html") + '">' +
            '<img src="' + linkFor("../../image/cropped_circle_image.png") + '" alt="Sakamoto logo">' +
            '<span><strong>Sakamoto POS</strong><span>Owner Workspace</span></span>' +
          "</a>" +
          '<nav class="owner-nav">' + navItems.map(renderItem).join("") + "</nav>" +
        "</aside>" +
        '<main class="owner-main">' +
          '<header class="owner-topbar">' +
            '<button class="owner-menu-button" type="button" aria-label="Open sidebar">' +
              '<svg viewBox="0 0 24 24" fill="none"><path d="M4 7h16"></path><path d="M4 12h16"></path><path d="M4 17h16"></path></svg>' +
            "</button>" +
          "</header>" +
          '<section class="owner-page" aria-label="Page content"></section>' +
        "</main>" +
      "</div>";

    document.querySelectorAll(".owner-nav-toggle").forEach(function (toggle) {
      toggle.addEventListener("click", function () {
        const group = toggle.closest(".owner-nav-group");
        const isOpen = group.classList.toggle("open");
        toggle.setAttribute("aria-expanded", String(isOpen));
      });
    });

    document.querySelector(".owner-menu-button").addEventListener("click", function () {
      document.body.classList.add("owner-sidebar-open");
    });

    document.querySelectorAll("[data-owner-close], .owner-nav a").forEach(function (target) {
      target.addEventListener("click", function () {
        document.body.classList.remove("owner-sidebar-open");
      });
    });
  }

  document.addEventListener("DOMContentLoaded", initOwnerLayout);
})();
