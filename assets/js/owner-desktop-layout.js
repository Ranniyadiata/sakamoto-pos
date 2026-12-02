/*
 * Shared Owner desktop workspace alignment.
 *
 * This deliberately starts above the tablet breakpoint.  Each page keeps its
 * existing responsive rules below 1025px; the common layer only normalizes the
 * wide workspace frame and the placement of the toolbar/profile controls.
 */
(function () {
  "use strict";

  if (document.getElementById("owner-desktop-layout")) return;

  var style = document.createElement("style");
  style.id = "owner-desktop-layout";
  style.textContent = `
    @media (min-width: 1025px) {
      /* Keep the desktop workspace anchored to the same full sidebar frame
         used by Sales by Item.  Some page-level minimum widths previously
         allowed the document itself to scroll sideways, which made the
         sidebar look clipped and shifted every content panel left. */
      html,
      body {
        max-width: 100% !important;
        overflow-x: clip !important;
      }

      .owner-layout {
        grid-template-columns: 256px minmax(0, 1fr) !important;
        max-width: 100% !important;
        overflow-x: clip !important;
        width: 100% !important;
      }

      .owner-sidebar {
        min-width: 0 !important;
        transform: none !important;
        width: 256px !important;
      }

      .owner-main,
      .owner-page {
        min-width: 0 !important;
        max-width: 100% !important;
        width: 100% !important;
      }

      .owner-page :is(.items-page, .categories-page, .barcode-page, .discount-page, .redeemable-page, .po-page, .manual-purchases-page, .transfer-orders-page, .adjust-page, .counts-page, .suppliers-page, .history-page, .valuation-page, .claims-page) {
        grid-template-columns: minmax(0, 1fr) !important;
        width: 100% !important;
        max-width: none !important;
        min-width: 0 !important;
        margin: 0 !important;
        align-content: start !important;
        justify-content: start !important;
      }

      .owner-page :is(.items-page, .categories-page, .barcode-page, .discount-page, .redeemable-page, .po-page, .manual-purchases-page, .transfer-orders-page, .adjust-page, .counts-page, .suppliers-page, .history-page, .valuation-page, .claims-page) > * {
        justify-self: stretch !important;
      }

      /* Some inventory screens render their panel through an inner grid. Keep
         that grid on the workspace track instead of letting its table content
         determine the desktop page width. */
      .owner-page .suppliers-page > [data-supplier-content],
      .owner-page .valuation-page > :is(.history-filters, .panel, .valuation-details-panel) {
        box-sizing: border-box !important;
        justify-self: stretch !important;
        max-width: none !important;
        min-width: 0 !important;
        width: 100% !important;
      }

      .owner-page .suppliers-page > [data-supplier-content] {
        grid-template-columns: minmax(0, 1fr) !important;
      }

      .owner-page .valuation-page .valuation-table {
        table-layout: auto !important;
        width: 100% !important;
      }

      .owner-page :is(.items-page, .categories-page, .barcode-page, .discount-page, .redeemable-page, .po-page, .manual-purchases-page, .transfer-orders-page, .adjust-page, .counts-page, .suppliers-page, .history-page, .valuation-page, .claims-page) > :is(.items-toolbar, .page-toolbar, .history-filters, .po-filters-bar, .barcode-filters-bar, .discount-filters-bar, .transfer-topbar, .report-toolbar).owner-profile-toolbar-host {
        align-items: center !important;
        align-content: center !important;
        display: flex !important;
        gap: 14px !important;
        justify-content: flex-start !important;
        margin: 0 !important;
        min-width: 0 !important;
        padding-top: 0 !important;
        width: 100% !important;
      }

      .owner-page :is(.items-page, .categories-page, .barcode-page, .discount-page, .redeemable-page, .po-page, .manual-purchases-page, .transfer-orders-page, .adjust-page, .counts-page, .suppliers-page, .history-page, .valuation-page, .claims-page) > :is(.items-toolbar, .page-toolbar, .history-filters, .po-filters-bar, .barcode-filters-bar, .discount-filters-bar, .transfer-topbar, .report-toolbar).owner-profile-toolbar-host > :is(.toolbar-group, .filter-row, .filter-group, .po-filters, .discount-filters, .transfer-filters, .transfer-secondary-filters, .toolbar-actions, .history-filters) {
        align-items: center !important;
        flex: 1 1 auto !important;
        justify-content: flex-start !important;
        margin-right: auto !important;
        min-width: 0 !important;
      }

      .owner-page :is(.items-page, .categories-page, .barcode-page, .discount-page, .redeemable-page, .po-page, .manual-purchases-page, .transfer-orders-page, .adjust-page, .counts-page, .suppliers-page, .history-page, .valuation-page, .claims-page) :is(.table-panel, .panel, .export-panel) {
        max-width: 100% !important;
        min-width: 0 !important;
        width: 100% !important;
      }

      .owner-page .counts-page .panel {
        justify-self: stretch !important;
      }

      .owner-page .counts-page .table-wrap {
        width: 100% !important;
      }

      .owner-page .counts-page .counts-table.keep-table {
        min-width: 940px !important;
        table-layout: auto !important;
        width: 100% !important;
      }

      .owner-page :is(.items-page, .categories-page, .barcode-page, .discount-page, .redeemable-page, .po-page, .manual-purchases-page, .transfer-orders-page, .adjust-page, .counts-page, .suppliers-page, .history-page, .valuation-page, .claims-page) :is(.owner-notification-shell, .owner-user-card) {
        align-self: center !important;
        flex: 0 0 auto !important;
      }

      .owner-page :is(.items-page, .categories-page, .barcode-page, .discount-page, .redeemable-page, .po-page, .manual-purchases-page, .transfer-orders-page, .adjust-page, .counts-page, .suppliers-page, .history-page, .valuation-page, .claims-page) > :is(.items-toolbar, .page-toolbar, .history-filters, .po-filters-bar, .barcode-filters-bar, .discount-filters-bar, .transfer-topbar, .report-toolbar).owner-profile-toolbar-host > .owner-notification-shell {
        margin-left: auto !important;
        margin-right: 0 !important;
      }

      .owner-page :is(.items-page, .categories-page, .barcode-page, .discount-page, .redeemable-page, .po-page, .manual-purchases-page, .transfer-orders-page, .adjust-page, .counts-page, .suppliers-page, .history-page, .valuation-page, .claims-page) > :is(.items-toolbar, .page-toolbar, .history-filters, .po-filters-bar, .barcode-filters-bar, .discount-filters-bar, .transfer-topbar, .report-toolbar).owner-profile-toolbar-host > .owner-user-card {
        margin: 0 !important;
      }

      .owner-page .claims-page > .history-filters.owner-profile-toolbar-host > .claims-filters {
        order: 0 !important;
        margin-left: 0 !important;
        margin-right: auto !important;
      }

      .owner-page .claims-page > .history-filters.owner-profile-toolbar-host > .owner-notification-shell {
        order: 1 !important;
        margin-left: auto !important;
        margin-right: 0 !important;
      }

      .owner-page .claims-page > .history-filters.owner-profile-toolbar-host > .owner-user-card {
        order: 2 !important;
        margin: 0 !important;
      }
    }

    /* At wide desktop widths the workspace matches the Sales by Item
       reference, so filter controls remain in one horizontal row. */
    @media (min-width: 1200px) {
      .owner-page :is(.items-page, .categories-page, .barcode-page, .discount-page, .redeemable-page, .po-page, .manual-purchases-page, .transfer-orders-page, .adjust-page, .counts-page, .suppliers-page, .history-page, .valuation-page, .claims-page) > :is(.items-toolbar, .page-toolbar, .history-filters, .po-filters-bar, .barcode-filters-bar, .discount-filters-bar, .transfer-topbar, .report-toolbar).owner-profile-toolbar-host > :is(.toolbar-group, .filter-row, .filter-group, .po-filters, .discount-filters, .transfer-filters, .transfer-secondary-filters, .toolbar-actions, .history-filters) {
        flex-wrap: nowrap !important;
      }
    }
  `;
  document.head.appendChild(style);

  /* Do not retain a horizontal document scroll position from a previous
     over-wide page. Page tables keep their own scroll containers. */
  if (window.matchMedia && window.matchMedia("(min-width: 1025px)").matches) {
    window.scrollTo(0, window.scrollY);
  }
}());
