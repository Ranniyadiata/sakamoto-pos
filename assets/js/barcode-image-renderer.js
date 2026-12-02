(function () {
  function formatPrice(value) {
    if (value === null || value === undefined || String(value).trim() === "") return "—";
    const price = Number(value);
    return Number.isFinite(price) ? "₱" + price.toFixed(2) : "—";
  }

  function formatExpirationDate(value) {
    const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return "N/A";
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (Number.isNaN(date.getTime())) return "N/A";
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
  }

  function isValidEan13(value) {
    if (!/^\d{13}$/.test(value)) return false;
    const digits = value.split("").map(Number);
    const checksum = digits.slice(0, 12).reduce(function (sum, digit, index) {
      return sum + digit * (index % 2 === 0 ? 1 : 3);
    }, 0);
    return (10 - (checksum % 10)) % 10 === digits[12];
  }

  function render(canvas, details) {
    const barcode = String(details && details.barcode || "").trim();
    if (!canvas || !barcode) throw new Error("A barcode is required to render the image.");
    if (typeof window.JsBarcode !== "function") throw new Error("Barcode renderer is unavailable.");

    canvas.width = 520;
    canvas.height = 280;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Unable to create barcode image canvas.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#111111";
    context.textAlign = "center";
    context.textBaseline = "top";
    context.font = "700 15px Arial, Helvetica, sans-serif";
    context.fillText(details.storeName || "", canvas.width / 2, 14);
    context.font = "700 20px Arial, Helvetica, sans-serif";
    context.fillText(details.productName || "Product", canvas.width / 2, 40);

    const barcodeCanvas = document.createElement("canvas");
    window.JsBarcode(barcodeCanvas, barcode, {
      format: isValidEan13(barcode) ? "EAN13" : "CODE128",
      width: 2,
      height: 105,
      displayValue: false,
      margin: 0,
      lineColor: "#000000",
      background: "#ffffff"
    });
    const barcodeWidth = Math.min(440, barcodeCanvas.width);
    context.drawImage(barcodeCanvas, (canvas.width - barcodeWidth) / 2, 72, barcodeWidth, 105);
    context.fillStyle = "#111111";
    context.font = "700 20px Consolas, Monaco, monospace";
    context.fillText(barcode, canvas.width / 2, 184);
    context.fillStyle = "#6B7280";
    context.font = "400 12px Arial, Helvetica, sans-serif";
    context.fillText("Price: " + formatPrice(details.price), canvas.width / 2, 218);
    context.fillText("Exp. Date: " + formatExpirationDate(details.expirationDate), canvas.width / 2, 238);
    return canvas;
  }

  function createPdf(canvases) {
    const pageWidth = 842;
    const pageHeight = 595;
    const columns = 4;
    const margin = 24;
    const gap = 10;
    const labelWidth = (pageWidth - margin * 2 - gap) / columns;
    const labelHeight = labelWidth * 280 / 520;
    const rowsPerPage = Math.floor((pageHeight - margin * 2 + gap) / (labelHeight + gap));
    const labelsPerPage = columns * rowsPerPage;
    const pages = [];
    const objects = [
      asciiBytes("<< /Type /Catalog /Pages 2 0 R >>"),
      asciiBytes("")
    ];

    for (let start = 0; start < canvases.length; start += labelsPerPage) {
      const pageCanvases = canvases.slice(start, start + labelsPerPage);
      const imageObjects = [];
      const commands = [];
      pageCanvases.forEach(function (canvas, index) {
        const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
        const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/.exec(dataUrl);
        if (!match) throw new Error("Unable to encode barcode label image.");
        const jpeg = base64Bytes(match[1]);
        const imageId = objects.length + 1;
        objects.push(imageObject(jpeg, canvas.width, canvas.height));
        const imageName = "Im" + index;
        imageObjects.push("/" + imageName + " " + imageId + " 0 R");

        const column = index % columns;
        const row = Math.floor(index / columns);
        const x = margin + column * (labelWidth + gap);
        const y = pageHeight - margin - labelHeight - row * (labelHeight + gap);
        commands.push("q " + labelWidth + " 0 0 " + labelHeight + " " + x + " " + y + " cm /" + imageName + " Do Q");
      });

      const contentId = objects.length + 1;
      const content = commands.join("\n");
      objects.push(streamObject(asciiBytes(content)));
      const pageId = objects.length + 1;
      const resources = "<< /XObject << " + imageObjects.join(" ") + " >> >>";
      objects.push(asciiBytes(
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + pageWidth + " " + pageHeight +
        "] /Resources " + resources + " /Contents " + contentId + " 0 R >>"
      ));
      pages.push(pageId);
    }

    objects[1] = asciiBytes("<< /Type /Pages /Kids [" + pages.map(function (id) {
      return id + " 0 R";
    }).join(" ") + "] /Count " + pages.length + " >>");
    const chunks = [asciiBytes("%PDF-1.4\n")];
    const offsets = [];
    let byteLength = chunks[0].length;
    objects.forEach(function (body, index) {
      const prefix = asciiBytes((index + 1) + " 0 obj\n");
      const suffix = asciiBytes("\nendobj\n");
      offsets.push(byteLength);
      chunks.push(prefix, body, suffix);
      byteLength += prefix.length + body.length + suffix.length;
    });

    const xrefOffset = byteLength;
    const xref = ["xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n"];
    offsets.forEach(function (offset) {
      xref.push(String(offset).padStart(10, "0") + " 00000 n \n");
    });
    xref.push("trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefOffset + "\n%%EOF");
    chunks.push(asciiBytes(xref.join("")));
    return concatenateBytes(chunks);
  }

  function imageObject(jpeg, width, height) {
    const header = asciiBytes(
      "<< /Type /XObject /Subtype /Image /Width " + width + " /Height " + height +
      " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + jpeg.length + " >>\nstream\n"
    );
    return concatenateBytes([header, jpeg, asciiBytes("\nendstream")]);
  }

  function streamObject(content) {
    return concatenateBytes([
      asciiBytes("<< /Length " + content.length + " >>\nstream\n"),
      content,
      asciiBytes("\nendstream")
    ]);
  }

  function base64Bytes(value) {
    const binary = window.atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  }

  function asciiBytes(value) {
    return new TextEncoder().encode(value);
  }

  function concatenateBytes(chunks) {
    const length = chunks.reduce(function (sum, chunk) {
      return sum + chunk.length;
    }, 0);
    const result = new Uint8Array(length);
    let offset = 0;
    chunks.forEach(function (chunk) {
      result.set(chunk, offset);
      offset += chunk.length;
    });
    return result;
  }

  window.SakamotoBarcodeImageRenderer = { render: render, createPdf: createPdf };
})();
