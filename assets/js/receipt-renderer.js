(function () {
  const DEFAULT_QR_CODE_LABEL = "Scan Here";

  function generateReceiptHTML(transaction, options) {
    const render = receiptRenderContext(transaction, options);
    return '<!DOCTYPE html><html><head><title>' + escapeHtml(render.title) + '</title>' +
      receiptStyleMarkup({
        paperWidth: render.paperWidth,
        printableWidth: render.printableWidth,
        printOffsetX: render.printOffsetX
      }) +
      '</head><body class="' + receiptBodyClass(render) + '">' + render.markup + '</body></html>';
  }

  function generateReceiptPreviewMarkup(transaction, options) {
    const render = receiptRenderContext(transaction, options);
    return receiptStyleMarkup({
      paperWidth: render.paperWidth,
      printableWidth: render.printableWidth,
      printOffsetX: render.printOffsetX,
      preview: true
    }) +
      '<div class="' + receiptBodyClass(render) + ' receipt-print-preview">' + render.markup + '</div>';
  }

  function receiptRenderContext(transaction, options) {
    const settings = options && (options.receiptConfiguration || options.settings) || {};
    const receipt = normalizeTransaction(transaction);
    const profile = receiptProfileForTransaction(settings, receipt, options);
    const tax = taxProfileForTransaction(settings, receipt, options);
    const title = options && options.title || receipt.receiptNumber || "Receipt";
    const paperWidth = receiptPaperWidth(options, profile);
    const printableWidth = receiptPrintableWidth(options, profile, paperWidth);
    const printOffsetX = receiptPrintOffsetX(options, profile, paperWidth);
    const debugBoundaryClass = receiptDebugBoundaryEnabled(options) ? ' receipt-print-debug-boundary' : '';
    return {
      debugBoundaryClass,
      markup: generateReceiptMarkup(receipt, { profile, tax }),
      paperWidth,
      printableWidth,
      printOffsetX,
      profile,
      receipt,
      tax,
      title
    };
  }

  function receiptBodyClass(render) {
    return "receipt-print receipt-paper-" + render.paperWidth + render.debugBoundaryClass;
  }

  function generateReceiptMarkup(transaction, options) {
    const receipt = normalizeTransaction(transaction);
    const profile = options && options.profile || receiptProfileForTransaction(options && options.settings || {}, receipt, options);
    const tax = options && options.tax || taxProfileForTransaction(options && options.settings || {}, receipt, options);
    const branchName = profile.storeName || receipt.branchName || receipt.storeName || "Main Branch";
    const storeName = profile.businessName || "Sakamoto Convenience Store";
    const address = profile.address || "";
    const taxLabel = receiptTaxLabelText(tax, profile);
    const tendered = Number(receipt.amountReceived || receipt.amountPaid || receipt.totalAmount || 0);
    const change = Number.isFinite(Number(receipt.changeAmount))
      ? Number(receipt.changeAmount)
      : Math.max(0, tendered - Number(receipt.totalAmount || 0));
    const hasRefund = receiptHasRefund(receipt);
    const remainingTotal = numberValue(receipt.remainingAmount);
    const taxAmount = receiptVatAmount(hasRefund ? remainingTotal : receipt.totalAmount, tax);
    const paymentLabel = receiptPaymentLabel(receipt);
    const qrMarkup = receiptWebsiteQrMarkup(profile);
    const loyaltyLine = loyaltyPointsLine(receipt, profile);
    const footerMessage = String(profile.footerMessage || "").trim();
    const thankYouMessage = String(profile.thankYouMessage || "").trim();
    const displayItems = hasRefund ? remainingReceiptItems(receipt.items) : receipt.items;
    const refundTotal = numberValue(receipt.refundAmount);
    return [
      '<section class="receipt receipt-paper">',
        '<div class="receipt-brand-block">',
          receiptTextBlock(profile.headerText, "receipt-header-text"),
          '<strong class="receipt-branch-name">' + escapeHtml(branchName) + '</strong>',
          '<span class="receipt-store-name">' + escapeHtml(storeName) + '</span>',
          address ? '<small>' + escapeHtml(address) + '</small>' : "",
          profile.contactNumber ? '<small>' + escapeHtml(profile.contactNumber) + '</small>' : "",
          profile.emailAddress ? '<small>' + escapeHtml(profile.emailAddress) + '</small>' : "",
          '<small class="receipt-tax-id">' + escapeHtml(taxLabel) + '</small>',
        '</div>',
        '<div class="receipt-divider"></div>',
        '<div class="receipt-transaction-block">',
          receiptLineMarkup(receipt.receiptNumberLabel, receipt.receiptNumber),
          receiptLineMarkup("Date", formatReceiptDateTime(receipt.dateTime || new Date()), "date"),
          hasRefund ? receiptLineMarkup("Status", receipt.status || receipt.refundType || "Refunded") : "",
          profile.showCashierName === false ? "" : receiptLineMarkup("Cashier", receipt.cashierName || "Cashier"),
        '</div>',
        '<div class="receipt-divider"></div>',
        '<div class="receipt-items-table">',
          '<div class="receipt-item-row receipt-item-head"><span>Item</span><span>Qty</span><span>Unit</span><span>Total</span></div>',
          displayItems.length ? displayItems.map(function (item) {
            return receiptItemRowMarkup(receiptItemDisplayName(item), formatQuantity(item.quantity), formatMoney(item.unitPrice), formatMoney(item.lineTotal));
          }).join("") : receiptTextBlock("No remaining purchased items.", "receipt-policy-text"),
        '</div>',
        refundDetailsMarkup(receipt),
        '<div class="receipt-divider"></div>',
        '<div class="receipt-summary-block">',
          Number(receipt.discountAmount || 0) > 0 ? receiptLineMarkup("Discount", discountDisplay(receipt)) : "",
          taxAmount > 0 && profile.showVatBreakdown !== false ? receiptLineMarkup("VAT " + formatReceiptTaxRate(tax.taxRate), formatMoney(taxAmount)) : "",
          hasRefund ? receiptLineMarkup("Original Total", formatMoney(receipt.totalAmount)) : "",
          hasRefund ? receiptLineMarkup("Refunded", formatMoney(refundTotal)) : "",
          receiptLineMarkup(hasRefund ? "REMAINING TOTAL" : "TOTAL", formatMoney(hasRefund ? remainingTotal : receipt.totalAmount), "total"),
          receiptLineMarkup(paymentLabel, formatMoney(tendered)),
          receiptLineMarkup("Change", formatMoney(change)),
          loyaltyLine,
        '</div>',
        qrMarkup,
        '<div class="receipt-divider"></div>',
        '<div class="receipt-footer-block">',
          receiptTextBlock(profile.returnPolicyText, "receipt-policy-text"),
          receiptTextBlock(thankYouMessage, "receipt-thank-you-text"),
          receiptTextBlock("THIS RECEIPT IS NOT VALID\nFOR CLAIMING OF INPUT TAX.", "receipt-tax-note"),
          receiptTextBlock(footerMessage, "receipt-footer-text"),
        '</div>',
      '</section>'
    ].join("");
  }

  function receiptStyleMarkup(options) {
    const preview = options && (options.preview || options.embedded);
    const paperWidth = receiptPaperWidth(options);
    const pageWidth = paperWidth === "80mm" ? "80mm" : "46mm";
    const paperPrintWidth = receiptPrintableWidth(options, null, paperWidth);
    const printOffsetX = receiptPrintOffsetX(options, null, paperWidth);
    const paperPaddingX = paperWidth === "80mm" ? "3.5mm" : "1mm";
    const paperPaddingY = paperWidth === "80mm" ? "3mm" : "2.2mm";
    const paperPrintFontSize = paperWidth === "80mm" ? "10px" : "8.8px";
    const paperPrintBrandSize = paperWidth === "80mm" ? "11px" : "9.8px";
    const paperPrintSmallSize = paperWidth === "80mm" ? "8.8px" : "8px";
    const paperPrintFootnoteSize = paperWidth === "80mm" ? "8.6px" : "8px";
    const paperPrintTaxNoteSize = paperWidth === "80mm" ? "8.2px" : "7.8px";
    const paperPrintHeadSize = paperWidth === "80mm" ? "8px" : "7.4px";
    const paperPrintTotalSize = paperWidth === "80mm" ? "10.6px" : "9.4px";
    const qrCodeSize = paperWidth === "80mm" ? "120px" : "120px";
    const itemColumns = paperWidth === "80mm"
      ? "26mm 7mm 13mm 14mm"
      : "12mm 4mm 11mm 11mm";
    const itemGap = paperWidth === "80mm" ? "1.5mm" : "1mm";
    return '<style>' + [
      preview ? "" : '@page{size:' + pageWidth + ' auto;margin:0}',
      preview ? "" : '*,*::before,*::after{box-sizing:border-box}',
      preview
        ? '.receipt-print-preview{width:' + pageWidth + ';max-width:100%;margin:0 auto;padding:0;background:#fff!important;color:#000!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
        : 'html{width:100%;margin:0;padding:0;background:#fff!important;color:#000!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{width:' + pageWidth + ';max-width:' + pageWidth + ';margin:0 auto;padding:0;background:#fff!important;color:#000!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}',
      '.receipt-paper{width:' + paperPrintWidth +
        ';max-width:' + paperPrintWidth +
        ';margin:0 auto' +
        ';padding:' + paperPaddingY + ' ' + paperPaddingX +
        ';box-sizing:border-box' +
        ';overflow:visible;background:#fff!important;color:#000!important;font-family:"Courier New",Courier,monospace;font-size:' + paperPrintFontSize +
        ';font-weight:700;line-height:1.42;letter-spacing:0;border:0' +
        ';border-radius:0' +
        ';box-shadow:none;transform:none!important;scale:1!important;zoom:1!important;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;font-synthesis:weight}',
      '.receipt-paper,.receipt-paper *,.receipt-paper *::before,.receipt-paper *::after{box-sizing:border-box;min-width:0;max-width:100%;color:#000!important;opacity:1!important;text-shadow:none!important;transform:none!important;scale:1!important;zoom:1!important;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}',
      '.receipt-brand-block{display:grid;gap:3px;text-align:center;justify-items:center}',
      '.receipt-brand-block strong{font-size:' + paperPrintBrandSize + ';font-weight:800;text-transform:uppercase;max-width:100%;overflow-wrap:anywhere}',
      '.receipt-brand-block span{font-weight:800;max-width:100%;overflow-wrap:anywhere}',
      '.receipt-brand-block small{font-size:' + paperPrintSmallSize + ';font-weight:700;max-width:100%;overflow-wrap:anywhere}',
      '.receipt-header-text,.receipt-footer-text,.receipt-thank-you-text,.receipt-policy-text,.receipt-tax-note{margin:0;text-align:center;font-weight:700;white-space:pre-line;overflow-wrap:anywhere}',
      '.receipt-header-text{font-size:' + paperPrintSmallSize + ';font-weight:800;text-transform:none}',
      '.receipt-store-name{margin-top:5px}',
      '.receipt-tax-id{margin-top:6px;text-transform:uppercase}',
      '.receipt-policy-text,.receipt-footer-text,.receipt-thank-you-text{font-size:' + paperPrintFootnoteSize + ';line-height:1.42}',
      '.receipt-tax-note{margin-top:8px;font-size:' + paperPrintTaxNoteSize + ';font-weight:800;line-height:1.42;text-transform:uppercase}',
      '.receipt-divider{height:1px;margin:8px 0;background:repeating-linear-gradient(90deg,#000 0 5px,#fff 5px 8px)}',
      '.receipt-line,.receipt-meta{display:grid;grid-template-columns:minmax(0,42%) minmax(0,1fr);align-items:start;gap:6px;min-height:18px;line-height:1.42;width:100%;max-width:100%}',
      '.receipt-line span,.receipt-meta span{min-width:0;max-width:100%;font-weight:700;overflow-wrap:anywhere;word-break:break-word}',
      '.receipt-line strong,.receipt-meta strong{min-width:0;max-width:100%;font-weight:800;text-align:right;overflow-wrap:anywhere;word-break:break-word;font-variant-numeric:tabular-nums}',
      '.receipt-line.date{grid-template-columns:max-content minmax(0,1fr);gap:8px}',
      '.receipt-line.date strong{white-space:nowrap;overflow-wrap:normal;word-break:normal}',
      '.receipt-line.total{border-top:1px solid #000;margin-top:5px;padding-top:6px;font-size:' + paperPrintTotalSize + ';font-weight:800;text-transform:uppercase}',
      '.receipt-transaction-block,.receipt-summary-block,.receipt-footer-block{display:grid;gap:3px}',
      '.receipt-items-table{display:grid;gap:4px;width:100%;max-width:100%;min-width:0}',
      '.receipt-item-row{display:grid;grid-template-columns:' + itemColumns + ';gap:' + itemGap + ';align-items:start;width:100%;max-width:100%;min-width:0;font-weight:700;line-height:1.42}',
      '.receipt-item-row span{min-width:0;max-width:100%;overflow-wrap:anywhere;word-break:break-word}',
      '.receipt-item-row span:nth-child(1){text-align:left}',
      '.receipt-item-row span:nth-child(2){text-align:center}',
      '.receipt-item-row span:nth-child(3),.receipt-item-row span:nth-child(4){text-align:right;white-space:nowrap;overflow-wrap:normal;word-break:normal;font-size:.95em}',
      '.receipt-item-head{font-size:' + paperPrintHeadSize + ';font-weight:800;text-transform:uppercase;border-bottom:1px solid #000;padding-bottom:2px}',
      '.receipt-item-qty{text-align:center;font-weight:700;font-variant-numeric:tabular-nums}',
      '.receipt-item-price,.receipt-item-total{text-align:right;font-weight:700;font-variant-numeric:tabular-nums}',
      '.receipt-loyalty-qr{border-top:1px solid #000;border-bottom:1px solid #000;margin:10px 0;padding:9px 0;display:grid!important;justify-items:center;gap:5px;text-align:center;font-size:' + paperPrintFootnoteSize + ';font-weight:700;line-height:1.42;break-inside:avoid;page-break-inside:avoid;width:100%;max-width:100%;min-width:0}',
      '.receipt-qr-copy{display:grid;gap:1px;line-height:1.35}',
      '.receipt-qr-copy strong{font-weight:800}',
      '.receipt-website-block{display:grid;justify-items:center;gap:2px;max-width:100%;line-height:1.35}',
      '.receipt-website-block strong{max-width:100%;font-weight:800;overflow-wrap:anywhere;word-break:break-word}',
      '.receipt-qr,.receipt-qr-image,.receipt-logo,.receipt-paper svg,.receipt-paper img{display:block!important;opacity:1!important;visibility:visible!important;filter:contrast(200%) grayscale(100%)!important}',
      '.receipt-qr,.receipt-qr-image{width:' + qrCodeSize + '!important;height:' + qrCodeSize + '!important;min-width:0;min-height:0;max-width:100%!important;max-height:' + qrCodeSize + ';margin:0 auto;object-fit:contain;border:0.8mm solid #fff;box-shadow:0 0 0 1px #000;background:#fff!important;image-rendering:pixelated}',
      '.receipt-qr path{fill:#000!important;stroke:none!important}',
      '.receipt-paper svg:not(.receipt-qr) path{fill:#000!important;stroke:#000!important}',
      '.receipt-paper svg rect{fill:#fff!important}',
      '.receipt-paper .receipt-qr-placeholder{color:#000!important;font-weight:800}',
      preview ? "" : '@media print{@page{size:' + pageWidth + ' auto;margin:0}html{width:100%!important;margin:0!important;padding:0!important;overflow:visible!important;background:#fff!important;color:#000!important;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}body{width:' + pageWidth + '!important;max-width:' + pageWidth + '!important;min-width:0!important;margin:0 auto!important;padding:0!important;overflow:visible!important;background:#fff!important;color:#000!important;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}*,*::before,*::after{box-sizing:border-box!important;min-width:0!important;max-width:100%!important;color:#000!important;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}.receipt-paper{display:block!important;width:' + paperPrintWidth + '!important;max-width:' + paperPrintWidth + '!important;margin-left:auto!important;margin-right:auto!important;margin-top:0!important;margin-bottom:0!important;padding:' + paperPaddingY + ' ' + paperPaddingX + '!important;overflow:visible!important;border:0!important;border-radius:0!important;box-shadow:none!important;background:#fff!important;color:#000!important;font-family:"Courier New",Courier,monospace!important;font-size:' + paperPrintFontSize + '!important;font-weight:700!important;line-height:1.45!important;left:auto!important;right:auto!important;position:relative!important;transform:translateX(' + printOffsetX + ')!important;transform-origin:left top!important;scale:1!important;zoom:1!important;page-break-after:auto;break-inside:avoid}.receipt-print-debug-boundary .receipt-paper{border:0.25mm solid #000!important}.receipt-brand-block strong,.receipt-brand-block span,.receipt-header-text,.receipt-line.total,.receipt-line.total *,.receipt-line strong,.receipt-meta strong,.receipt-item-head,.receipt-tax-note,.receipt-qr-copy strong,.receipt-website-block strong{font-weight:800!important}.receipt-line span,.receipt-meta span,.receipt-item-qty,.receipt-item-price,.receipt-item-total,.receipt-policy-text,.receipt-footer-text,.receipt-thank-you-text,.receipt-loyalty-qr{font-weight:700!important}.receipt-divider{background:repeating-linear-gradient(90deg,#000 0 5px,#fff 5px 8px)!important}.receipt-item-head,.receipt-line.total,.receipt-loyalty-qr{border-color:#000!important}.receipt-line,.receipt-meta,.receipt-item-row{line-height:1.45!important}.receipt-loyalty-qr{display:grid!important}.receipt-qr,.receipt-qr-image,.receipt-logo,.receipt-paper svg,.receipt-paper img{display:block!important;visibility:visible!important;opacity:1!important;filter:contrast(200%) grayscale(100%)!important}.receipt-qr path{fill:#000!important;stroke:none!important}.receipt-paper svg:not(.receipt-qr) path{fill:#000!important;stroke:#000!important}.receipt-paper svg rect{fill:#fff!important}}'
    ].join("") + '</style>';
  }

  function receiptPaperWidth(options, profile) {
    const source = options && (
      options.paperWidth ||
      options.receiptPaperWidth ||
      options.receiptPaperSize ||
      options.thermalPaperWidth
    ) || profile && (
      profile.paperWidth ||
      profile.receiptPaperWidth ||
      profile.receiptPaperSize ||
      profile.thermalPaperWidth ||
      profile.paper_width
    ) || "";
    const value = String(source || "").toLowerCase().replace(/[\s_-]+/g, "");
    return value === "80" || value === "80mm" || value === "pos80" || value === "pos80mm" ? "80mm" : "58mm";
  }

  function receiptPrintableWidth(options, profile, paperWidth) {
    const source = options && (
      options.printableWidth ||
      options.receiptPrintableWidth ||
      options.thermalPrintableWidth ||
      options.paperPrintableWidth
    ) || profile && (
      profile.printableWidth ||
      profile.receiptPrintableWidth ||
      profile.thermalPrintableWidth ||
      profile.paperPrintableWidth ||
      profile.printable_width
    ) || "";
    const rawValue = String(source || "").toLowerCase().replace("mm", "").trim();
    const numeric = Number(rawValue);
    if (rawValue && Number.isFinite(numeric)) {
      const max = paperWidth === "80mm" ? 68 : 46;
      const min = paperWidth === "80mm" ? 50 : 40;
      return Math.min(max, Math.max(min, numeric)) + "mm";
    }
    return paperWidth === "80mm" ? "68mm" : "46mm";
  }

  function receiptPrintOffsetX(options, profile, paperWidth) {
    const source = options && (
      options.printOffsetX ||
      options.receiptPrintOffsetX ||
      options.thermalPrintOffsetX ||
      options.printOffset ||
      options.receiptPrintLeftOffset
    ) || profile && (
      profile.printOffsetX ||
      profile.receiptPrintOffsetX ||
      profile.thermalPrintOffsetX ||
      profile.printOffset ||
      profile.receiptPrintLeftOffset ||
      profile.print_offset_x ||
      profile.receipt_print_offset_x
    ) || receiptPrintOffsetFromStorage();
    const rawValue = String(source || "").toLowerCase().replace("mm", "").trim();
    let numeric = Number(rawValue);
    if (rawValue && Number.isFinite(numeric)) {
      if (numeric > 0) numeric = -numeric;
      return Math.max(-6, Math.min(-1, numeric)) + "mm";
    }
    return paperWidth === "80mm" ? "0mm" : "-6mm";
  }

  function receiptPrintOffsetFromStorage() {
    try {
      if (!window.localStorage) return "";
      return window.localStorage.getItem("receiptPrintOffsetX") ||
        window.localStorage.getItem("receiptThermalPrintOffsetX") ||
        window.localStorage.getItem("receiptPrintLeftOffset") ||
        "";
    } catch (error) {
      return "";
    }
  }

  function receiptDebugBoundaryEnabled(options) {
    if (options && (options.debugPrintBoundary || options.receiptDebugBoundary || options.printBoundaryDebug)) return true;
    try {
      const search = window.location && window.location.search || "";
      if (search && /(?:[?&])receipt(?:Print)?Debug(?:Boundary)?(?:=1|=true|&|$)/i.test(search + "&")) return true;
      if (window.localStorage) {
        const value = String(window.localStorage.getItem("receiptPrintDebugBoundary") || window.localStorage.getItem("receiptDebugBoundary") || "").toLowerCase();
        return value === "1" || value === "true" || value === "on";
      }
    } catch (error) {}
    return false;
  }

  async function printReceiptWindowWhenReady(printWindow, debug) {
    try {
      const readyState = printWindow.document.readyState;
      if (readyState === "loading") {
        await new Promise(function (resolve) {
          printWindow.document.addEventListener("DOMContentLoaded", resolve, { once: true });
        });
      }
      const images = Array.from(printWindow.document.images || []);
      logDebug(debug, "Print payload QR image count", printWindow.document.querySelectorAll(".receipt-qr-image").length);
      await Promise.all(images.map(function (image) {
        if (image.complete && image.naturalWidth !== 0) return Promise.resolve();
        return new Promise(function (resolve) {
          image.addEventListener("load", resolve, { once: true });
          image.addEventListener("error", resolve, { once: true });
        });
      }));
      if (printWindow.document.fonts && printWindow.document.fonts.ready) await printWindow.document.fonts.ready;
      if (printWindow.requestAnimationFrame) {
        await new Promise(function (resolve) {
          printWindow.requestAnimationFrame(function () {
            printWindow.requestAnimationFrame(resolve);
          });
        });
      } else {
        await new Promise(function (resolve) { printWindow.setTimeout(resolve, 50); });
      }
      logDebug(debug, "QR image generated and loaded before print", images.some(function (image) {
        return image.classList && image.classList.contains("receipt-qr-image") && image.complete && image.naturalWidth > 0;
      }));
    } catch (error) {
      logDebug(debug, "Print asset readiness wait failed", error && error.message || error);
    }
    printWindow.addEventListener("afterprint", function () {
      try {
        if (printWindow.opener && !printWindow.opener.closed) printWindow.opener.focus();
      } catch (error) {}
      try {
        printWindow.close();
      } catch (error) {}
    }, { once: true });
    printWindow.focus();
    printWindow.print();
  }

  function normalizeTransaction(source) {
    const transaction = source && typeof source === "object" ? source : {};
    const items = Array.isArray(transaction.items) ? transaction.items : [];
    const pendingSync = String(transaction.syncStatus || transaction.sync_status || "").toLowerCase() === "pending_sync";
    const clientTransactionId = clean(transaction.clientTransactionId || transaction.client_transaction_id || transaction.id);
    const temporaryOfflineReference = clean(transaction.temporaryOfflineReference || transaction.temporary_offline_reference) ||
      (pendingSync && clientTransactionId
        ? temporaryOfflineReferenceForClientId(clientTransactionId, transaction.completedAt || transaction.createdAt || transaction.created_at || transaction.dateTime || transaction.date_time)
        : "");
    return {
      id: transaction.id,
      clientTransactionId: clientTransactionId,
      temporaryOfflineReference: temporaryOfflineReference,
      syncStatus: pendingSync ? "pending_sync" : String(transaction.syncStatus || transaction.sync_status || ""),
      receiptNumber: pendingSync && temporaryOfflineReference
        ? temporaryOfflineReference
        : clean(transaction.receiptNumber || transaction.referenceNumber || transaction.reference_number || transaction.transactionReference || "")
          .replace(/(?:&#x0*a0;|&#0*160;|&nbsp;|\u00a0)/gi, ""),
      receiptNumberLabel: pendingSync && temporaryOfflineReference ? "Temporary Ref" : "Receipt #",
      dateTime: transaction.completedAt || transaction.createdAt || transaction.created_at || transaction.dateTime || transaction.date_time || new Date().toISOString(),
      storeId: transaction.storeId || transaction.store_id || transaction.branchId || transaction.branch_id || "",
      storeName: transaction.storeName || transaction.store_name || transaction.branchName || transaction.branch_name || "",
      branchName: transaction.branchName || transaction.branch_name || transaction.storeName || transaction.store_name || "",
      cashierName: transaction.cashierName || transaction.cashier_name || "Cashier",
      paymentMethod: transaction.paymentMethod || transaction.payment_method || "Cash",
      paymentProvider: transaction.paymentProvider || transaction.payment_provider || "",
      walletProvider: transaction.walletProvider || transaction.wallet_provider || "",
      cardProvider: transaction.cardProvider || transaction.card_provider || transaction.cardType || transaction.card_type || "",
      amountReceived: numberValue(transaction.amountReceived ?? transaction.amount_received ?? transaction.amountPaid ?? transaction.amount_paid ?? transaction.totalAmount ?? transaction.total_amount),
      amountPaid: numberValue(transaction.amountPaid ?? transaction.amount_paid ?? transaction.amountReceived ?? transaction.amount_received ?? transaction.totalAmount ?? transaction.total_amount),
      changeAmount: transaction.changeAmount ?? transaction.change_amount,
      status: transaction.receiptStatus || transaction.receipt_status || transaction.status || "",
      discountAmount: numberValue(transaction.discountAmount ?? transaction.discount_amount),
      discountName: transaction.discountName || transaction.discount_name || "",
      discountType: transaction.discountType || transaction.discount_type || "",
      discountValue: transaction.discountValue ?? transaction.discount_value,
      totalAmount: numberValue(transaction.totalAmount ?? transaction.total_amount),
      refundAmount: numberValue(transaction.refundAmount ?? transaction.refund_amount),
      remainingAmount: numberValue(transaction.remainingAmount ?? transaction.remaining_amount ?? transaction.remainingBalance ?? transaction.remaining_balance ?? Math.max(0, numberValue(transaction.totalAmount ?? transaction.total_amount) - numberValue(transaction.refundAmount ?? transaction.refund_amount))),
      refundType: transaction.refundType || transaction.refund_type || "",
      refundReason: transaction.refundReason || transaction.refund_reason || "",
      refundedAt: transaction.refundedAt || transaction.refunded_at || "",
      refunds: Array.isArray(transaction.refunds) ? transaction.refunds : Array.isArray(transaction.refundHistory) ? transaction.refundHistory : Array.isArray(transaction.refund_history) ? transaction.refund_history : [],
      receiptProfile: objectValue(transaction.receiptProfile || transaction.receipt_profile || transaction.receiptSettings || transaction.receipt_settings),
      taxProfile: objectValue(transaction.taxProfile || transaction.tax_profile),
      loyaltyPoints: transaction.loyaltyPoints ?? transaction.loyalty_points ?? transaction.loyaltyPointsEarned ?? transaction.loyalty_points_earned,
      items: items.map(normalizeReceiptItem)
    };
  }

  function normalizeReceiptItem(item) {
    const source = item || {};
    const product = source.product || {};
    const quantity = numberValue(source.quantity);
    const unitPrice = numberValue(source.unitPrice ?? source.unit_price ?? product.price);
    const returnedQuantity = numberValue(source.returnedQuantity ?? source.returned_quantity);
    const remainingQuantity = Math.max(0, quantity - returnedQuantity);
    return {
      name: source.name || source.itemName || source.item_name || product.name || "Item",
      type: source.type || source.lineType || source.line_type || (product.isReward || product.is_reward ? "Redemption" : ""),
      quantity,
      returnedQuantity,
      remainingQuantity,
      unitPrice,
      lineTotal: numberValue(source.lineTotal ?? source.line_total ?? unitPrice * quantity)
    };
  }

  function temporaryOfflineReferenceForClientId(clientTransactionId, dateValue) {
    const clientId = String(clientTransactionId || "");
    const date = dateValue ? new Date(dateValue) : new Date();
    const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
    const year = String(safeDate.getFullYear()).slice(-2);
    const month = String(safeDate.getMonth() + 1).padStart(2, "0");
    const day = String(safeDate.getDate()).padStart(2, "0");
    let hash = 2166136261;
    for (let index = 0; index < clientId.length; index += 1) {
      hash = Math.imul(hash ^ clientId.charCodeAt(index), 16777619);
    }
    const suffix = (hash >>> 0).toString(36).toUpperCase().padStart(7, "0");
    return "OFF-" + year + month + day + "-" + suffix;
  }

  function receiptHasRefund(receipt) {
    return Number(receipt && receipt.refundAmount || 0) > 0 ||
      String(receipt && (receipt.status || receipt.refundType) || "").toLowerCase().includes("refund") ||
      Boolean(receipt && receipt.refunds && receipt.refunds.length);
  }

  function remainingReceiptItems(items) {
    return (items || []).map(function (item) {
      const quantity = Math.max(0, numberValue(item.remainingQuantity));
      return Object.assign({}, item, {
        quantity,
        lineTotal: numberValue(quantity * numberValue(item.unitPrice))
      });
    }).filter(function (item) {
      return numberValue(item.quantity) > 0;
    });
  }

  function refundDetailsMarkup(receipt) {
    const refunds = receipt && receipt.refunds || [];
    if (!refunds.length) return "";
    return [
      '<div class="receipt-divider"></div>',
      '<div class="receipt-refund-block">',
        receiptTextBlock("REFUND DETAILS", "receipt-refund-title"),
        refunds.map(function (refund) {
          const items = refund.items || refund.refundedItems || refund.refunded_items || [];
          return [
            receiptLineMarkup("Refund Ref", refund.refundReference || refund.refund_reference || refund.reference || "N/A"),
            receiptLineMarkup("Refund Date", formatReceiptDateTime(refund.createdAt || refund.created_at || receipt.refundedAt || "")),
            receiptLineMarkup("Refund Type", refund.refundType || refund.refund_type || receipt.refundType || "Refund"),
            receiptLineMarkup("Refund Amount", formatMoney(refund.refundAmount || refund.refund_amount || 0)),
            receiptTextBlock("Items Refunded:", "receipt-policy-text"),
            items.map(function (item) {
              const quantity = item.quantityRefunded || item.quantity_refunded || item.refundQuantity || item.refund_quantity || item.quantity || 0;
              const unitPrice = item.unitPrice || item.unit_price || 0;
              const amount = item.refundAmount || item.refund_amount || Number(quantity || 0) * Number(unitPrice || 0);
              return receiptItemRowMarkup(
                item.productName || item.product_name || item.itemName || item.item_name || item.name || "Item",
                formatQuantity(quantity),
                formatMoney(unitPrice),
                formatMoney(amount)
              );
            }).join(""),
            receiptTextBlock("Reason: " + (refund.reason || refund.refundReason || refund.refund_reason || receipt.refundReason || "N/A"), "receipt-policy-text")
          ].join("");
        }).join("")
      , '</div>'
    ].join("");
  }

  function receiptProfileForTransaction(settings, transaction, options) {
    const receipt = normalizeTransaction(transaction);
    const defaults = defaultReceiptProfile(receipt);
    const direct = objectValue(options && options.receiptProfile);
    const configured = configuredReceiptProfile(settings, receipt);
    return Object.assign({}, defaults, receipt.receiptProfile, direct, configured);
  }

  function taxProfileForTransaction(settings, transaction, options) {
    const receipt = normalizeTransaction(transaction);
    const direct = objectValue(options && options.taxProfile);
    const configured = configuredTaxProfile(settings, receipt);
    return Object.assign({}, defaultTaxProfile(), receipt.taxProfile, direct, configured);
  }

  function configuredReceiptProfile(settings, receipt) {
    const config = objectValue(settings);
    const key = configurationKeyForTransaction(config, receipt);
    return key && config.receiptProfiles ? objectValue(config.receiptProfiles[key]) : {};
  }

  function configuredTaxProfile(settings, receipt) {
    const config = objectValue(settings);
    const key = configurationKeyForTransaction(config, receipt);
    return key && config.storeProfiles ? objectValue(config.storeProfiles[key]) : {};
  }

  function mergeReceiptConfigurationForBranch(settings, storeId, receiptProfile, taxProfile) {
    const next = Object.assign({}, settings || {});
    const key = String(storeId || "").trim();
    if (key && receiptProfile) next.receiptProfiles = Object.assign({}, next.receiptProfiles || {}, { [key]: receiptProfile });
    else if (receiptProfile) next.receiptProfile = receiptProfile;
    if (key && taxProfile) next.storeProfiles = Object.assign({}, next.storeProfiles || {}, { [key]: taxProfile });
    else if (taxProfile) Object.assign(next, taxProfile);
    return next;
  }

  function configurationKeyForTransaction(settings, transaction) {
    return String(transaction && (transaction.storeId || transaction.store_id || transaction.branchId || transaction.branch_id) || "").trim();
  }

  function defaultReceiptProfile(transaction) {
    return {
      storeName: transaction && (transaction.branchName || transaction.storeName) || "Main Branch",
      businessName: "Sakamoto Convenience Store",
      address: "",
      contactNumber: "",
      emailAddress: "",
      websiteUrl: "",
      qrCodeLabel: "",
      headerText: "",
      footerMessage: "",
      thankYouMessage: "",
      returnPolicyText: "",
      showTinOnReceipt: true,
      showVatBreakdown: true,
      showCashierName: true,
      showLoyaltyPoints: false
    };
  }

  function defaultTaxProfile() {
    return {
      taxType: "Non-VAT",
      taxRate: "0",
      tinNumber: "",
      vatRegistrationNumber: "",
      taxStatus: "Registered"
    };
  }

  function receiptTaxLabelText(tax, profile) {
    const taxType = String(tax && tax.taxType || "Non-VAT").toUpperCase().replace("NON VAT", "NON-VAT");
    const tin = String(tax && tax.tinNumber || "").trim();
    const vatRegistrationNumber = String(tax && tax.vatRegistrationNumber || "").trim();
    const showTin = !profile || profile.showTinOnReceipt !== false;
    return taxType +
      (showTin && tin ? " \u2022 TIN: " + tin : "") +
      (vatRegistrationNumber ? " \u2022 VAT REG: " + vatRegistrationNumber : "");
  }

  function receiptVatAmount(total, tax) {
    const rate = Math.max(0, Number(tax && tax.taxRate) || 0);
    const type = String(tax && tax.taxType || "").toLowerCase();
    const status = String(tax && tax.taxStatus || "").toLowerCase();
    if (type !== "vat" || status === "exempt" || status === "inactive" || rate <= 0) return 0;
    return Number(total || 0) - (Number(total || 0) / (1 + rate / 100));
  }

  function receiptWebsiteQrMarkup(profile) {
    if (!window.SakamotoReceiptQr) return "";
    const websiteUrl = profile && (profile.websiteUrl || profile.businessWebsite);
    const normalizedUrl = window.SakamotoReceiptQr.normalizeWebsiteUrl(websiteUrl);
    if (!normalizedUrl) return "";
    try {
      return window.SakamotoReceiptQr.receiptSectionMarkup(normalizedUrl, {
        renderAs: "image",
        className: "receipt-qr receipt-qr-image",
        cellSize: 8,
        margin: 2,
        qrCodeLabel: String(profile.qrCodeLabel || profile.websiteQrLabel || profile.loyaltyQrLabel || "").trim() || DEFAULT_QR_CODE_LABEL
      });
    } catch (error) {
      return "";
    }
  }

  function loyaltyPointsLine(receipt, profile) {
    if (!profile || profile.showLoyaltyPoints !== true) return "";
    const raw = receipt.loyaltyPoints;
    const value = raw === null || raw === undefined || raw === "" ? "0 pts" : String(raw).match(/pts?$/i) ? String(raw) : String(raw) + " pts";
    return receiptLineMarkup("Loyalty Points", value);
  }

  function receiptPaymentLabel(receipt) {
    const method = clean(receipt && receipt.paymentMethod);
    const provider = clean(receipt && (receipt.paymentProvider || receipt.walletProvider || receipt.cardProvider));
    const methodKey = paymentMethodKey(method);

    if (methodKey === "cash") return "Cash";
    if (methodKey === "loyalty" || methodKey === "redemption") return "Loyalty Redemption";
    if (isWalletPaymentMethod(method) || isWalletPaymentMethod(provider)) {
      return provider && !isWalletPaymentMethod(provider) ? provider : "Digital Wallet";
    }
    if (isCardPaymentMethod(method) || isCardPaymentMethod(provider)) {
      if (provider && !isCardPaymentMethod(provider)) return provider;
      if (method && !isCardPaymentMethod(method)) return method;
      return "Card";
    }
    if (provider) return provider;
    return method || "Cash";
  }

  function paymentMethodKey(value) {
    return String(value || "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  }

  function isWalletPaymentMethod(value) {
    return ["ewallet", "digitalwallet", "wallet"].includes(paymentMethodKey(value));
  }

  function isCardPaymentMethod(value) {
    return ["card", "creditcard", "debitcard"].includes(paymentMethodKey(value));
  }

  function discountDisplay(receipt) {
    const amount = Number(receipt && receipt.discountAmount || 0);
    const name = String(receipt && receipt.discountName || "").trim();
    if (!amount) return formatMoney(0);
    return formatMoney(amount) + (name ? " (" + name + ")" : "");
  }

  function formatMoney(value) {
    return "\u20b1" + Number(value || 0).toFixed(2);
  }

  function formatQuantity(value) {
    const number = Number(value || 0);
    return Math.abs(number - Math.trunc(number)) < 0.001 ? String(Math.trunc(number)) : String(Math.round(number * 1000) / 1000);
  }

  function formatReceiptDateTime(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString("en-US", {
      month: "2-digit",
      day: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true
    }).replace(",", "");
  }

  function formatReceiptTaxRate(value) {
    const number = Number(value || 0);
    return Number.isFinite(number) && number > 0 ? Number(number.toFixed(2)).toString() + "%" : "";
  }

  function receiptLineMarkup(label, value, className) {
    return '<div class="receipt-line' + (className ? ' ' + escapeHtml(className) : '') + '"><span>' + escapeHtml(label) + '</span><strong>' + escapeHtml(value || "N/A") + '</strong></div>';
  }

  function receiptItemRowMarkup(name, quantity, unitPrice, lineTotal) {
    return '<div class="receipt-item-row">' +
      '<span class="receipt-item-name">' + escapeHtml(name || "Item") + '</span>' +
      '<span class="receipt-item-qty">' + escapeHtml(quantity) + '</span>' +
      '<span class="receipt-item-price">' + escapeHtml(unitPrice) + '</span>' +
      '<span class="receipt-item-total">' + escapeHtml(lineTotal) + '</span>' +
    '</div>';
  }

  function receiptItemDisplayName(item) {
    const name = clean(item && item.name) || "Item";
    const type = String(item && item.type || "").trim().toLowerCase();
    return type === "redemption" && !/\(redemption\)$/i.test(name) ? name + " (Redemption)" : name;
  }

  function receiptTextBlock(value, className) {
    const text = String(value || "").trim();
    if (!text) return "";
    return '<p class="' + escapeHtml(className || "receipt-text") + '">' + escapeHtml(text).replace(/\n/g, "<br>") + '</p>';
  }

  function objectValue(value) {
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
    if (typeof value === "string" && value.trim()) {
      try {
        const parsed = JSON.parse(value);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
      } catch (error) {
        return {};
      }
    }
    return {};
  }

  function numberValue(value) {
    const number = Number(value || 0);
    return Number.isFinite(number) ? number : 0;
  }

  function clean(value) {
    return String(value || "").trim();
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char];
    });
  }

  function logDebug(debug, label, value) {
    if (typeof debug === "function") debug(label, value);
  }

  window.SakamotoReceiptRenderer = {
    generateReceiptHTML,
    generateReceiptMarkup,
    generateReceiptPreviewMarkup,
    mergeReceiptConfigurationForBranch,
    printReceiptWindowWhenReady,
    receiptProfileForTransaction,
    receiptStyleMarkup,
    taxProfileForTransaction
  };
})();
