(function () {
  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }

  function normalizeWebsiteUrl(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : "https://" + raw;
    try {
      const url = new URL(candidate);
      if (!/^https?:$/.test(url.protocol) || !url.hostname) return "";
      const host = url.hostname;
      const isLocalhost = host === "localhost";
      const isIpv4 = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
      const isIpv6 = host.includes(":");
      if (!host.includes(".") && !isLocalhost && !isIpv4 && !isIpv6) return "";
      if (url.pathname === "/" && !url.search && !url.hash) return url.origin;
      return url.href;
    } catch (_) {
      return "";
    }
  }

  function statusForValue(value) {
    const raw = String(value || "").trim();
    if (!raw) return { label: "Not Configured", className: "not-configured" };
    return normalizeWebsiteUrl(raw)
      ? { label: "Active", className: "active" }
      : { label: "Invalid URL", className: "invalid" };
  }

  function displayWebsiteUrl(value) {
    return normalizeWebsiteUrl(value).replace(/^https?:\/\//i, "").replace(/\/$/, "");
  }

  function svgMarkup(value, options) {
    const url = normalizeWebsiteUrl(value);
    if (!url) return "";
    if (typeof window.qrcode !== "function") throw new Error("QR Code library is not loaded.");

    const settings = options || {};
    const qr = window.qrcode(0, settings.errorCorrectionLevel || "M");
    qr.addData(url, "Byte");
    qr.make();

    const count = qr.getModuleCount();
    let path = "";
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (qr.isDark(row, col)) path += "M" + col + " " + row + "h1v1H" + col + "z";
      }
    }

    const label = settings.ariaLabel || "Website QR code";
    return '<svg class="' + escapeHtml(settings.className || "receipt-qr") + '" viewBox="0 0 ' + count + " " + count + '" role="img" aria-label="' + escapeHtml(label) + '" shape-rendering="crispEdges" focusable="false"><path d="' + path + '"></path></svg>';
  }

  function dataUrl(value, options) {
    const url = normalizeWebsiteUrl(value);
    if (!url) return "";
    if (typeof window.qrcode !== "function") throw new Error("QR Code library is not loaded.");

    const settings = options || {};
    const qr = window.qrcode(0, settings.errorCorrectionLevel || "M");
    qr.addData(url, "Byte");
    qr.make();
    return qr.createDataURL(settings.cellSize || 6, settings.margin == null ? 2 : settings.margin);
  }

  function imageMarkup(value, options) {
    const url = normalizeWebsiteUrl(value);
    if (!url) return "";
    const settings = options || {};
    const label = settings.ariaLabel || "Website QR code";
    const className = settings.className || "receipt-qr receipt-qr-image";
    return '<img class="' + escapeHtml(className) + '" src="' + escapeHtml(dataUrl(url, settings)) + '" alt="' + escapeHtml(label) + '" decoding="sync">';
  }

  function receiptSectionMarkup(value, options) {
    const settings = options || {};
    const url = normalizeWebsiteUrl(value);
    if (!url) return "";
    const qrCodeLabel = String(settings.qrCodeLabel || "").trim();
    const qrMarkup = settings.renderAs === "image" || settings.renderAs === "img"
      ? imageMarkup(url, settings)
      : svgMarkup(url, settings);
    return [
      '<div class="' + escapeHtml(settings.sectionClassName || "receipt-loyalty-qr") + '">',
        qrMarkup,
        settings.scanText === false ? "" : '<div class="' + escapeHtml(settings.scanTextClassName || "receipt-qr-copy") + '"><strong>' + escapeHtml(qrCodeLabel) + '</strong></div>',
        '<div class="' + escapeHtml(settings.websiteClassName || "receipt-website-block") + '"><strong>' + escapeHtml(displayWebsiteUrl(url)) + "</strong></div>",
      "</div>"
    ].join("");
  }

  window.SakamotoReceiptQr = {
    dataUrl,
    displayWebsiteUrl,
    escapeHtml,
    imageMarkup,
    normalizeWebsiteUrl,
    receiptSectionMarkup,
    statusForValue,
    svgMarkup
  };
})();
