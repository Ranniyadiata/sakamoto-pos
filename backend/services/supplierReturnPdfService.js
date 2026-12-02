const PDFDocument = require("pdfkit");
const { listSupplierReturnClaims } = require("./supplierReturnClaimService");
const { httpError } = require("../utils/httpError");
const { groupStatus } = require("../../assets/js/supplier-return-group-status");

const PAGE_MARGIN = 42;
const PAGE_BOTTOM = 42;
const COLUMNS = [
  { title: "ITEM / ISSUE", width: 130 },
  { title: "PURCHASE / BATCH", width: 90 },
  { title: "QTY", width: 55, align: "right" },
  { title: "UNIT COST", width: 68, align: "right" },
  { title: "RETURN VALUE", width: 75, align: "right" },
  { title: "STATUS", width: 78 },
  { title: "REFUND / CREDIT", width: 90, align: "right" },
  { title: "REPLACEMENT", width: 122 }
];

async function downloadSupplierReturnPdf(returnId, user) {
  const claims = await listSupplierReturnClaims(user);
  const selectedClaim = findReturnClaim(claims, returnId);
  if (!selectedClaim) throw httpError(404, "Return record not found, or you do not have access to it.");

  const selectedGroupKey = returnGroupingKey(selectedClaim);
  const returnClaims = claims.filter(function (claim) {
    return returnGroupingKey(claim) === selectedGroupKey;
  });
  const buffer = await renderSupplierReturnPdf(returnClaims);
  const returnNumber = selectedClaim.returnGroupId || selectedClaim.claimNumber || "return-" + selectedClaim.id;
  return {
    buffer,
    filename: "Supplier_Return_" + String(returnNumber).replace(/[^A-Za-z0-9._-]/g, "-") + ".pdf",
    mimeType: "application/pdf"
  };
}

function findReturnClaim(claims, requestedId) {
  const normalizedId = String(requestedId || "");
  const returnNumberMatch = normalizedId.match(/^RET-(\d+)$/i);
  const legacyClaimId = returnNumberMatch ? Number(returnNumberMatch[1]) : 0;
  return claims.find(function (claim) {
    return returnGroupingKey(claim) === normalizedId;
  }) || claims.find(function (claim) {
    return (legacyClaimId && Number(claim.id) === legacyClaimId) ||
      String(claim.claimNumber || "") === normalizedId;
  });
}

function returnGroupingKey(claim) {
  if (claim.returnGroupId) return String(claim.returnGroupId);
  const claimId = Number(claim.id);
  return Number.isSafeInteger(claimId) && claimId > 0
    ? "RET-" + String(claimId).padStart(8, "0")
    : String(claim.claimNumber || "");
}

function renderSupplierReturnPdf(claims) {
  return new Promise(function (resolve, reject) {
    const first = claims[0];
    const document = new PDFDocument({
      size: "LETTER",
      layout: "landscape",
      margins: { top: PAGE_MARGIN, right: PAGE_MARGIN, bottom: PAGE_MARGIN, left: PAGE_MARGIN },
      bufferPages: true,
      info: {
        Title: "Supplier Return " + (first.returnGroupId || first.claimNumber || ""),
        Author: "Sakamoto Convenience Store",
        Subject: "Supplier return document"
      }
    });
    const chunks = [];
    document.on("data", function (chunk) { chunks.push(chunk); });
    document.on("error", reject);
    document.on("end", function () { resolve(Buffer.concat(chunks)); });

    const left = PAGE_MARGIN;
    const right = document.page.width - PAGE_MARGIN;
    const tableWidth = right - left;
    const returnValue = claims.reduce(function (total, claim) {
      return total + Number(claim.quantity || 0) * Number(claim.unitCost || 0);
    }, 0);
    const refundTotal = claims.reduce(function (total, claim) {
      return total + (claim.status === "refunded" ? Number(claim.refundAmount || 0) : 0);
    }, 0);
    const outstandingRefund = claims.reduce(function (total, claim) {
      if (claim.status !== "refunded") return total;
      const expectedRefund = Math.round(Number(claim.quantity || 0) * Number(claim.unitCost || 0) * 100) / 100;
      return total + Math.max(0, expectedRefund - Number(claim.refundAmount || 0));
    }, 0);
    const totalQuantity = claims.reduce(function (total, claim) {
      return total + Number(claim.quantity || 0);
    }, 0);
    const references = Array.from(new Set(claims.map(function (claim) {
      return cleanText(claim.purchaseReference);
    }).filter(Boolean))).join(", ");
    let y = PAGE_MARGIN;
    let rowY = 0;

    function addPage(continued, sectionTitle) {
      document.addPage({
        size: "LETTER",
        layout: "landscape",
        margins: { top: PAGE_MARGIN, right: PAGE_MARGIN, bottom: PAGE_MARGIN, left: PAGE_MARGIN }
      });
      y = PAGE_MARGIN;
      if (continued) {
        document.font("Helvetica-Bold").fontSize(17).fillColor("#111111")
          .text("Supplier return " + (first.returnGroupId || first.claimNumber || "") + " (continued)", left, y, { width: tableWidth });
        y += 32;
        if (sectionTitle === "Items (continued)") {
          drawItemsHeader();
          rowY = y + 20;
        } else {
          if (sectionTitle) {
            document.font("Helvetica-Bold").fontSize(10).fillColor("#111111")
              .text(sectionTitle, left, y);
            y += 20;
          }
          rowY = y;
        }
      }
    }

    function drawItemsHeader() {
      let x = left;
      COLUMNS.forEach(function (column) {
        document.font("Helvetica-Bold").fontSize(7.5).fillColor("#111111")
          .text(column.title, x, y, { width: column.width - 5, align: column.align || "left" });
        x += column.width;
      });
      y += 14;
      drawRule(y);
      y += 12;
    }

    function drawRow(claim) {
      const replacementQuantity = Number(claim.replacementQuantity || 0);
      const cells = [
        cleanText(claim.itemName) + "\n" + issueLabel(claim.issueType) +
          (claim.notes ? "\nNotes: " + cleanText(claim.notes) : ""),
        cleanText(claim.purchaseReference) + "\n" + (claim.batchId ? "Batch #" + claim.batchId : "Missing item report") +
          (claim.supplierReference ? "\nSupplier ref: " + cleanText(claim.supplierReference) : ""),
        formatQuantity(claim.quantity) + " " + cleanText(claim.stockUnit),
        formatMoney(claim.unitCost),
        formatMoney(Number(claim.quantity) * Number(claim.unitCost)),
        statusLabel(claim.status),
        claim.refundAmount === null ? "—" : formatMoney(claim.refundAmount) +
          (claim.refundDate ? "\n" + formatDate(claim.refundDate) : ""),
        claim.replacementQuantity === null ? "—" : formatQuantity(replacementQuantity) + " / " +
          formatQuantity(claim.quantity) + " " + cleanText(claim.stockUnit) +
          "\nBatch #" + (claim.replacementBatchId || "—") +
          (claim.replacementReceivedDate ? " · " + formatDate(claim.replacementReceivedDate) : "")
      ];
      const fontSize = 8;
      const heights = cells.map(function (text, index) {
        return document.font("Helvetica").fontSize(fontSize).heightOfString(text, {
          width: COLUMNS[index].width - 5,
          lineGap: 1
        });
      });
      const rowHeight = Math.max(22, Math.max.apply(null, heights) + 8);
      if (rowY + rowHeight > document.page.height - PAGE_BOTTOM) {
        addPage(true, "Items (continued)");
      }
      let x = left;
      cells.forEach(function (text, index) {
        const column = COLUMNS[index];
        document.font("Helvetica").fontSize(fontSize).fillColor("#111111")
          .text(text, x, rowY + 3, {
            width: column.width - 5,
            align: column.align || "left",
            lineGap: 1
          });
        x += column.width;
      });
      rowY += rowHeight;
      drawRule(rowY);
      rowY += 7;
    }

    function drawRule(ruleY) {
      document.strokeColor("#999999").lineWidth(0.5)
        .moveTo(left, ruleY).lineTo(right, ruleY).stroke();
    }

    document.font("Helvetica-Bold").fontSize(22).fillColor("#111111")
      .text("Supplier return " + (first.returnGroupId || first.claimNumber || ""), left, y, { width: tableWidth });
    y += 34;
    drawMetadata("Date:", formatDate(first.createdAt), "Status:", statusLabel(groupStatus(claims)));
    drawMetadata("Supplier:", first.supplierName || "—", "Branch:", first.storeName || "—");
    drawMetadata("Created by:", first.createdBy || "—", "Purchase reference:", references || "—");
    drawMetadata("Total items:", String(claims.length), "Total quantity:", formatQuantity(totalQuantity));
    y += 12;
    document.font("Helvetica-Bold").fontSize(10).fillColor("#111111")
      .text("Returned items", left, y);
    y += 17;
    drawItemsHeader();
    rowY = y;
    claims.forEach(drawRow);
    y = rowY + 12;
    if (y + 90 > document.page.height - PAGE_BOTTOM) {
      addPage(true, "");
    }
    document.font("Helvetica-Bold").fontSize(10).fillColor("#111111")
      .text("Summary", left, y);
    document.font("Helvetica-Bold").fontSize(9).fillColor("#111111")
      .text("Result", right - 180, y, { width: 180, align: "right" });
    y += 8;
    drawRule(y);
    y += 13;
    drawSummaryRow("Return value", returnValue);
    drawSummaryRow("Confirmed refund / credit", refundTotal);
    if (outstandingRefund > 0) drawSummaryRow("Outstanding refund / credit", outstandingRefund);
    y += 3;
    document.font("Helvetica").fontSize(7.5).fillColor("#333333")
      .text("Return value is calculated from the original unit cost and returned quantity. Confirmed refund or supplier credit is recorded separately.", left, y, {
        width: tableWidth
      });

    document.end();

    function drawMetadata(labelA, valueA, labelB, valueB) {
      const columnWidth = tableWidth / 2;
      document.font("Helvetica-Bold").fontSize(9).fillColor("#111111")
        .text(labelA, left, y, { width: 96, lineBreak: false, ellipsis: true });
      document.font("Helvetica-Bold").fontSize(9).fillColor("#111111")
        .text(labelB, left + columnWidth, y, { width: 96, lineBreak: false, ellipsis: true });
      document.font("Helvetica").fontSize(9).fillColor("#111111")
        .text(cleanText(valueA || "—"), left + 98, y, { width: columnWidth - 104, lineBreak: false, ellipsis: true });
      document.font("Helvetica").fontSize(9).fillColor("#111111")
        .text(cleanText(valueB || "—"), left + columnWidth + 98, y, { width: columnWidth - 104, lineBreak: false, ellipsis: true });
      y += 16;
    }

    function drawSummaryRow(label, amount) {
      document.font("Helvetica").fontSize(9).fillColor("#111111")
        .text(label, left, y, { width: tableWidth - 180 });
      document.font("Helvetica").fontSize(9).text(formatMoney(amount), right - 180, y, {
        width: 180,
        align: "right"
      });
      y += 17;
    }
  });
}

function cleanText(value) {
  return String(value === null || value === undefined ? "" : value)
    .replace(/[\r\n\t]+/g, " ")
    .trim();
}

function formatMoney(value) {
  return "PHP " + Number(value || 0).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatQuantity(value) {
  return Number(value || 0).toLocaleString("en-PH", { maximumFractionDigits: 3 });
}

function formatDate(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value).slice(0, 10) : parsed.toLocaleDateString("en-PH", {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}

function issueLabel(issueType) {
  return {
    damaged: "Damaged",
    expired: "Expired",
    near_expired: "Near Expired",
    missing: "Missing"
  }[issueType] || cleanText(issueType);
}

function statusLabel(status) {
  return {
    pending: "Pending",
    returned: "Returned / Credit Pending",
    refunded: "Refunded / Credited",
    replaced: "Replaced",
    rejected: "Rejected",
    completed: "Completed",
    in_progress: "In Progress",
    ready_to_complete: "Ready to Complete"
  }[status] || cleanText(status);
}

module.exports = { downloadSupplierReturnPdf, renderSupplierReturnPdf };
