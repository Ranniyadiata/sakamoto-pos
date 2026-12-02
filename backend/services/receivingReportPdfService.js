const fs = require("fs");
const path = require("path");
const PDFDocument = require("pdfkit");
const sharp = require("sharp");
const { getReceivingReportDetail } = require("./receivingReportService");
const { httpError } = require("../utils/httpError");

const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
const ASSETS_ROOT = path.join(PROJECT_ROOT, "assets");
const PAGE_MARGIN = 42;
const PAGE_BOTTOM = 54;
const COLORS = {
  ink: "#111827",
  text: "#20242a",
  muted: "#687280",
  border: "#dde1e6",
  softBorder: "#e6e9ee",
  panel: "#FFF1F3",
  success: "#16794c",
  successBg: "#ecfdf3",
  warning: "#9a5b00",
  warningBg: "#fff8e8",
  danger: "#b42318",
  dangerBg: "#fef2f2",
  white: "#ffffff"
};

async function createReceivingReportsPdf(identifiers, user) {
  const normalized = normalizeIdentifiers(identifiers);
  if (!normalized.length) {
    throw httpError(400, "Please select at least one receiving report.");
  }

  const reports = [];
  for (const identifier of normalized) {
    reports.push(await getReceivingReportDetail(identifier, user));
  }

  const evidenceImages = await loadEvidenceImages(reports);
  const buffer = await renderReceivingReportsPdf(reports, evidenceImages);
  return {
    buffer,
    filename: receivingReportsPdfFilename(reports)
  };
}

function normalizeIdentifiers(identifiers) {
  if (!Array.isArray(identifiers)) return [];
  return Array.from(new Set(identifiers.map(function (identifier) {
    return String(identifier === undefined || identifier === null ? "" : identifier).trim();
  }).filter(Boolean))).slice(0, 100);
}

async function loadEvidenceImages(reports) {
  const sources = new Set();
  reports.forEach(function (report) {
    (report.items || []).forEach(function (item) {
      (item.inspections || []).forEach(function (inspection) {
        (inspection.evidence || []).forEach(function (photo) {
          if (photo && photo.path) sources.add(String(photo.path));
        });
      });
    });
  });

  const images = new Map();
  for (const source of sources) {
    const filePath = localAssetPath(source);
    if (!filePath) {
      images.set(source, null);
      continue;
    }
    try {
      const input = await fs.promises.readFile(filePath);
      const output = await sharp(input)
        .rotate()
        .resize({ width: 1200, height: 900, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 84, mozjpeg: true })
        .toBuffer();
      images.set(source, output);
    } catch (error) {
      images.set(source, null);
    }
  }
  return images;
}

function localAssetPath(source) {
  let pathname = String(source || "").trim();
  if (!pathname) return null;
  try {
    pathname = new URL(pathname, "http://localhost").pathname;
    pathname = decodeURIComponent(pathname);
  } catch (error) {
    return null;
  }
  const assetsIndex = pathname.toLowerCase().indexOf("/assets/");
  if (assetsIndex < 0) return null;
  const relativePath = pathname.slice(assetsIndex + "/assets/".length).replace(/\//g, path.sep);
  const resolved = path.resolve(ASSETS_ROOT, relativePath);
  if (resolved !== ASSETS_ROOT && !resolved.startsWith(ASSETS_ROOT + path.sep)) return null;
  return resolved;
}

function renderReceivingReportsPdf(reports, evidenceImages) {
  return new Promise(function (resolve, reject) {
    const document = new PDFDocument({
      autoFirstPage: false,
      bufferPages: true,
      compress: true,
      info: {
        Title: reports.length === 1
          ? "Receiving Report " + cleanText(reports[0]?.transfer?.transferNumber)
          : "Receiving Reports",
        Author: "Sakamoto Convenience Store",
        Subject: "Receiving report audit document"
      }
    });
    const chunks = [];
    document.on("data", function (chunk) { chunks.push(chunk); });
    document.on("error", reject);
    document.on("end", function () { resolve(Buffer.concat(chunks)); });

    const renderer = new ReceivingReportPdfRenderer(document, evidenceImages);
    reports.forEach(function (report) {
      renderer.renderReport(report);
    });
    renderer.addPageFooters();
    document.end();
  });
}

class ReceivingReportPdfRenderer {
  constructor(document, evidenceImages) {
    this.document = document;
    this.evidenceImages = evidenceImages;
    this.y = PAGE_MARGIN;
    this.currentTransferNumber = "";
  }

  renderReport(report) {
    this.currentTransferNumber = cleanText(report?.transfer?.transferNumber) || "Receiving Report";
    this.addPage(false);
    this.drawReportHeader(report);
    this.drawTransferInformation(report);
    this.drawItems(report.items || []);
    this.drawTimeline(report.timeline || []);
  }

  addPage(continuation) {
    this.document.addPage({
      size: "A4",
      margins: { top: PAGE_MARGIN, right: PAGE_MARGIN, bottom: 0, left: PAGE_MARGIN }
    });
    this.y = PAGE_MARGIN;
    if (!continuation) return;

    const width = this.contentWidth();
    this.document
      .font("Helvetica-Bold")
      .fontSize(9)
      .fillColor(COLORS.text)
      .text("RECEIVING REPORT " + this.currentTransferNumber + " - CONTINUED", PAGE_MARGIN, this.y, {
        width,
        characterSpacing: 0.3
      });
    this.y += 18;
    this.document
      .strokeColor(COLORS.border)
      .lineWidth(0.7)
      .moveTo(PAGE_MARGIN, this.y)
      .lineTo(PAGE_MARGIN + width, this.y)
      .stroke();
    this.y += 16;
  }

  ensureSpace(height) {
    const pageHeight = this.document.page.height;
    if (this.y + height <= pageHeight - PAGE_BOTTOM) return false;
    this.addPage(true);
    return true;
  }

  drawReportHeader(report) {
    const transfer = report.transfer || {};
    const width = this.contentWidth();
    const status = cleanText(transfer.status || transfer.finalReceivingStatus || "Completed");
    const statusStyle = pdfStatusStyle(status);

    this.document
      .font("Helvetica-Bold")
      .fontSize(7)
      .fillColor(COLORS.muted)
      .text("RECEIVING REPORT", PAGE_MARGIN, this.y, { width, characterSpacing: 1.1 });
    this.y += 14;
    this.document
      .font("Helvetica-Bold")
      .fontSize(19)
      .fillColor(COLORS.ink)
      .text(cleanText(transfer.transferNumber) || "Receiving Report Details", PAGE_MARGIN, this.y, {
        width: width - 118,
        lineBreak: false,
        ellipsis: true
      });

    const statusWidth = Math.max(72, this.document.widthOfString(status) + 22);
    this.document
      .roundedRect(PAGE_MARGIN + width - statusWidth, this.y - 2, statusWidth, 23, 11)
      .fillAndStroke(statusStyle.background, statusStyle.border);
    this.document
      .font("Helvetica-Bold")
      .fontSize(7.5)
      .fillColor(statusStyle.text)
      .text(status, PAGE_MARGIN + width - statusWidth, this.y + 5, {
        width: statusWidth,
        align: "center",
        lineBreak: false,
        ellipsis: true
      });

    this.y += 31;
    this.document
      .font("Helvetica-Bold")
      .fontSize(9.5)
      .fillColor(COLORS.text)
      .text(
        (cleanText(transfer.fromBranch) || "Source Branch") +
          "  ->  " +
          (cleanText(transfer.toBranch) || "Destination Branch"),
        PAGE_MARGIN,
        this.y,
        { width, lineBreak: false, ellipsis: true }
      );
    this.y += 21;
    this.document
      .strokeColor(COLORS.border)
      .lineWidth(0.8)
      .moveTo(PAGE_MARGIN, this.y)
      .lineTo(PAGE_MARGIN + width, this.y)
      .stroke();
    this.y += 18;
  }

  drawTransferInformation(report) {
    const transfer = report.transfer || {};
    const fields = [
      ["Ordered By", transfer.sender || transfer.sentBy || "Not recorded"],
      ["Transfer Date", formatDateTime(transfer.transferDate)],
      ["Received By", transfer.receiver || transfer.receivedBy || "Not received"],
      ["Received Date", formatDateTime(transfer.receivedDate) || "Not received"],
      ["Total Items", String((report.items || []).length)],
      ["Total Sent", formatQuantity(transfer.sentQuantity ?? transfer.totalQuantity)],
      ["Total Received", formatQuantity(transfer.totalReceivedQuantity)],
      ["Good", formatQuantity(transfer.goodQuantity)],
      ["Damaged", formatQuantity(transfer.damagedQuantity)],
      ["Missing", formatQuantity(transfer.missingQuantity)]
    ];

    this.drawSectionBar("TRANSFER INFORMATION");
    const width = this.contentWidth();
    const columns = 4;
    const cellWidth = width / columns;
    const cellHeight = 46;
    fields.forEach((field, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const x = PAGE_MARGIN + column * cellWidth;
      const y = this.y + row * cellHeight;
      this.document
        .rect(x, y, cellWidth, cellHeight)
        .fillAndStroke(COLORS.panel, COLORS.softBorder);
      this.document
        .font("Helvetica-Bold")
        .fontSize(6.2)
        .fillColor(COLORS.muted)
        .text(cleanText(field[0]).toUpperCase(), x + 9, y + 8, {
          width: cellWidth - 18,
          characterSpacing: 0.4,
          lineBreak: false
        });
      this.document
        .font("Helvetica-Bold")
        .fontSize(8.2)
        .fillColor(COLORS.ink)
        .text(cleanText(field[1]) || "Not recorded", x + 9, y + 22, {
          width: cellWidth - 18,
          height: 18,
          ellipsis: true
        });
    });
    this.y += cellHeight * Math.ceil(fields.length / columns) + 12;

    const issueTotals = (report.items || []).reduce(function (totals, item) {
      totals.damaged += Number(item.damagedQuantity || 0);
      totals.missing += Number(item.missingQuantity || 0);
      return totals;
    }, { damaged: 0, missing: 0 });
    const hasIssues = issueTotals.damaged > 0 || issueTotals.missing > 0;
    const background = hasIssues ? COLORS.dangerBg : COLORS.successBg;
    const border = hasIssues ? "#fecaca" : "#b9dfc8";
    const textColor = hasIssues ? COLORS.danger : COLORS.success;
    const title = hasIssues ? "Receiving issues require review" : "No damaged or missing items reported";
    const detail = hasIssues
      ? formatQuantity(issueTotals.damaged) + " damaged | " + formatQuantity(issueTotals.missing) + " missing"
      : "All recorded inspection quantities were received without an exception.";

    this.document.roundedRect(PAGE_MARGIN, this.y, width, 42, 5).fillAndStroke(background, border);
    this.document
      .font("Helvetica-Bold")
      .fontSize(8.2)
      .fillColor(textColor)
      .text(title, PAGE_MARGIN + 11, this.y + 8, { width: width - 22, lineBreak: false });
    this.document
      .font("Helvetica")
      .fontSize(7.5)
      .fillColor(textColor)
      .text(detail, PAGE_MARGIN + 11, this.y + 23, { width: width - 22, lineBreak: false, ellipsis: true });
    this.y += 58;
  }

  drawItems(items) {
    this.ensureSpace(55);
    this.drawSectionHeading("INSPECTION", "Item Inspection Results", items.length + " item" + (items.length === 1 ? "" : "s"));
    if (!items.length) {
      this.drawEmptyState("No receiving inspection items were recorded.");
      return;
    }
    items.forEach((item) => this.drawItem(item));
  }

  drawItem(item) {
    const damaged = Number(item.damagedQuantity || 0);
    const missing = Number(item.missingQuantity || 0);
    const remaining = Number(item.remainingQuantity || 0);
    const hasIssue = damaged > 0 || missing > 0;
    const status = hasIssue ? "Issue Reported" : remaining > 0 ? "Not Fully Received" : "Received";
    const style = pdfStatusStyle(status);
    const width = this.contentWidth();
    const inspections = item.inspections || [];
    const firstInspectionHeight = inspections.length ? this.inspectionHeight(inspections[0]) : 30;

    this.ensureSpace(74 + firstInspectionHeight + 12);
    const headerY = this.y;
    this.document
      .roundedRect(PAGE_MARGIN, headerY, width, 34, 4)
      .fillAndStroke(hasIssue ? "#fff8f7" : COLORS.panel, hasIssue ? "#f2b8b5" : COLORS.border);
    if (hasIssue) {
      this.document.rect(PAGE_MARGIN, headerY, 4, 34).fill(COLORS.danger);
    }
    this.document
      .font("Helvetica-Bold")
      .fontSize(9)
      .fillColor(COLORS.ink)
      .text(cleanText(item.itemName) || "Unnamed Item", PAGE_MARGIN + 11, headerY + 7, {
        width: width - 135,
        lineBreak: false,
        ellipsis: true
      });
    const itemMeta = [item.barcode, item.category].filter(Boolean).map(cleanText).join(" | ");
    this.document
      .font("Helvetica")
      .fontSize(6.5)
      .fillColor(COLORS.muted)
      .text(itemMeta, PAGE_MARGIN + 11, headerY + 20, {
        width: width - 135,
        lineBreak: false,
        ellipsis: true
      });

    const statusWidth = 94;
    this.document
      .roundedRect(PAGE_MARGIN + width - statusWidth - 9, headerY + 7, statusWidth, 20, 10)
      .fillAndStroke(style.background, style.border);
    this.document
      .font("Helvetica-Bold")
      .fontSize(6.5)
      .fillColor(style.text)
      .text(status, PAGE_MARGIN + width - statusWidth - 9, headerY + 13, {
        width: statusWidth,
        align: "center",
        lineBreak: false
      });
    this.y += 34;

    const quantities = [
      ["Good Quantity", item.goodQuantity, ""],
      ["Damaged Quantity", item.damagedQuantity, damaged > 0 ? COLORS.danger : COLORS.ink],
      ["Missing Quantity", item.missingQuantity, missing > 0 ? COLORS.danger : COLORS.ink],
      ["Remaining Quantity", item.remainingQuantity, remaining > 0 ? COLORS.warning : COLORS.ink]
    ];
    const quantityWidth = width / quantities.length;
    quantities.forEach((quantity, index) => {
      const x = PAGE_MARGIN + index * quantityWidth;
      this.document.rect(x, this.y, quantityWidth, 40).fillAndStroke(COLORS.white, COLORS.softBorder);
      this.document
        .font("Helvetica")
        .fontSize(6.4)
        .fillColor(COLORS.muted)
        .text(quantity[0], x + 9, this.y + 8, { width: quantityWidth - 18, lineBreak: false });
      this.document
        .font("Helvetica-Bold")
        .fontSize(8.5)
        .fillColor(quantity[2] || COLORS.ink)
        .text(formatQuantity(quantity[1]) + " " + cleanText(item.unit || "pcs").trim(), x + 9, this.y + 21, {
          width: quantityWidth - 18,
          lineBreak: false,
          ellipsis: true
        });
    });
    this.y += 40;

    if (!inspections.length) {
      this.document
        .rect(PAGE_MARGIN, this.y, width, 30)
        .fillAndStroke(COLORS.white, COLORS.softBorder);
      this.document
        .font("Helvetica")
        .fontSize(7.4)
        .fillColor(COLORS.muted)
        .text("No detailed inspection entry was recorded.", PAGE_MARGIN + 10, this.y + 10, {
          width: width - 20,
          lineBreak: false
        });
      this.y += 30;
    } else {
      inspections.forEach((inspection) => this.drawInspection(inspection, item));
    }
    this.y += 12;
  }

  drawInspection(inspection, item) {
    const issue = Number(inspection.damagedQuantity || 0) > 0 || Number(inspection.missingQuantity || 0) > 0;
    const reason = issue ? cleanText(inspection.issueReason || "No reason was recorded.") : "";
    const notes = cleanText(inspection.inspectionNotes);
    const evidence = (inspection.evidence || []).slice(0, 3);
    const width = this.contentWidth();
    const innerWidth = width - 20;
    const height = this.inspectionHeight(inspection);

    if (this.ensureSpace(height + 10)) {
      this.drawItemContinuation(item);
    }

    const top = this.y;
    this.document
      .rect(PAGE_MARGIN, top, width, height)
      .fillAndStroke(issue ? "#fffafa" : COLORS.white, issue ? "#fecaca" : COLORS.softBorder);
    this.document
      .font("Helvetica-Bold")
      .fontSize(7.5)
      .fillColor(COLORS.text)
      .text("Inspected by " + cleanText(inspection.inspectedBy || "System"), PAGE_MARGIN + 10, top + 9, {
        width: width * 0.55,
        lineBreak: false,
        ellipsis: true
      });
    this.document
      .font("Helvetica")
      .fontSize(6.7)
      .fillColor(COLORS.muted)
      .text(formatDateTime(inspection.inspectedAt), PAGE_MARGIN + width * 0.58, top + 9, {
        width: width * 0.38 - 10,
        align: "right",
        lineBreak: false
      });

    let cursorY = top + 28;
    if (reason) {
      const reasonHeight = 19 + this.textHeight(reason, innerWidth - 18, 7.3);
      this.document.rect(PAGE_MARGIN + 10, cursorY, innerWidth, reasonHeight).fill(COLORS.dangerBg);
      this.document.rect(PAGE_MARGIN + 10, cursorY, 3, reasonHeight).fill("#dc2626");
      this.document
        .font("Helvetica-Bold")
        .fontSize(6.3)
        .fillColor(COLORS.danger)
        .text("DAMAGE OR DISCREPANCY REASON", PAGE_MARGIN + 20, cursorY + 6, {
          width: innerWidth - 20,
          lineBreak: false
        });
      this.document
        .font("Helvetica")
        .fontSize(7.3)
        .fillColor("#7f1d1d")
        .text(reason, PAGE_MARGIN + 20, cursorY + 17, { width: innerWidth - 25, lineGap: 1 });
      cursorY += reasonHeight + 8;
    }
    if (notes) {
      this.document
        .font("Helvetica")
        .fontSize(7.3)
        .fillColor(COLORS.text)
        .text("Inspection notes: " + notes, PAGE_MARGIN + 10, cursorY, { width: innerWidth, lineGap: 1 });
      cursorY += this.textHeight("Inspection notes: " + notes, innerWidth, 7.3) + 8;
    }

    if (!evidence.length) {
      this.document
        .font("Helvetica-Bold")
        .fontSize(6.8)
        .fillColor(issue ? COLORS.danger : COLORS.muted)
        .text("PHOTO EVIDENCE: NONE UPLOADED", PAGE_MARGIN + 10, cursorY + 4, {
          width: innerWidth,
          lineBreak: false
        });
    } else {
      this.document
        .font("Helvetica-Bold")
        .fontSize(6.5)
        .fillColor(COLORS.muted)
        .text("UPLOADED PHOTO EVIDENCE", PAGE_MARGIN + 10, cursorY, {
          width: innerWidth,
          lineBreak: false,
          characterSpacing: 0.35
        });
      cursorY += 13;
      const gap = 8;
      const imageColumns = evidence.length;
      const imageWidth = (innerWidth - gap * (imageColumns - 1)) / imageColumns;
      const imageHeight = evidenceImageHeight(evidence.length);
      evidence.forEach((photo, index) => {
        const x = PAGE_MARGIN + 10 + index * (imageWidth + gap);
        this.document.rect(x, cursorY, imageWidth, imageHeight).fillAndStroke("#f3f4f6", COLORS.border);
        const image = this.evidenceImages.get(String(photo.path));
        if (image) {
          try {
            this.document.image(image, x + 3, cursorY + 3, {
              fit: [imageWidth - 6, imageHeight - 6],
              align: "center",
              valign: "center"
            });
          } catch (error) {
            this.drawUnavailableImage(x, cursorY, imageWidth, imageHeight);
          }
        } else {
          this.drawUnavailableImage(x, cursorY, imageWidth, imageHeight);
        }
      });
    }
    this.y = top + height;
  }

  drawItemContinuation(item) {
    const width = this.contentWidth();
    this.document
      .rect(PAGE_MARGIN, this.y, width, 27)
      .fillAndStroke(COLORS.panel, COLORS.border);
    this.document
      .font("Helvetica-Bold")
      .fontSize(8)
      .fillColor(COLORS.ink)
      .text((cleanText(item.itemName) || "Unnamed Item") + " - inspection continued", PAGE_MARGIN + 10, this.y + 9, {
        width: width - 20,
        lineBreak: false,
        ellipsis: true
      });
    this.y += 27;
  }

  drawUnavailableImage(x, y, width, height) {
    this.document
      .font("Helvetica")
      .fontSize(6.5)
      .fillColor(COLORS.muted)
      .text("Image unavailable", x + 5, y + Math.max(8, (height - 8) / 2), {
        width: width - 10,
        align: "center",
        lineBreak: false
      });
  }

  inspectionHeight(inspection) {
    const issue = Number(inspection.damagedQuantity || 0) > 0 || Number(inspection.missingQuantity || 0) > 0;
    const reason = issue ? cleanText(inspection.issueReason || "No reason was recorded.") : "";
    const notes = cleanText(inspection.inspectionNotes);
    const evidence = (inspection.evidence || []).slice(0, 3);
    const innerWidth = this.contentWidth() - 20;
    let height = 34;
    if (reason) height += 25 + this.textHeight(reason, innerWidth - 18, 7.3);
    if (notes) height += 9 + this.textHeight("Inspection notes: " + notes, innerWidth, 7.3);
    height += evidence.length ? 27 + evidenceImageHeight(evidence.length) : 24;
    return Math.max(58, height);
  }

  drawTimeline(timeline) {
    this.ensureSpace(55);
    this.drawSectionHeading("AUDIT TRAIL", "Receiving Timeline", "");
    if (!timeline.length) {
      this.drawEmptyState("No timeline entries were recorded.");
      return;
    }

    timeline.forEach((entry) => {
      const notes = cleanText(entry.notes);
      const meta = [entry.performedBy, entry.branch, formatDateTime(entry.date)].filter(Boolean).map(cleanText).join(" | ");
      const width = this.contentWidth() - 28;
      const height = 31 +
        (notes ? this.textHeight(notes, width, 7.2) + 4 : 0) +
        (meta ? this.textHeight(meta, width, 6.5) + 3 : 0);
      this.ensureSpace(height + 6);
      const top = this.y;
      this.document
        .strokeColor(COLORS.border)
        .lineWidth(1.2)
        .moveTo(PAGE_MARGIN + 7, top)
        .lineTo(PAGE_MARGIN + 7, top + height)
        .stroke();
      this.document.circle(PAGE_MARGIN + 7, top + 8, 3.2).fill(COLORS.text);
      this.document
        .font("Helvetica-Bold")
        .fontSize(8)
        .fillColor(COLORS.ink)
        .text(cleanText(entry.label || "Transfer activity"), PAGE_MARGIN + 22, top + 2, {
          width,
          lineBreak: false,
          ellipsis: true
        });
      let cursorY = top + 16;
      if (notes) {
        this.document.font("Helvetica").fontSize(7.2).fillColor(COLORS.text).text(notes, PAGE_MARGIN + 22, cursorY, {
          width,
          lineGap: 1
        });
        cursorY += this.textHeight(notes, width, 7.2) + 4;
      }
      if (meta) {
        this.document.font("Helvetica").fontSize(6.5).fillColor(COLORS.muted).text(meta, PAGE_MARGIN + 22, cursorY, {
          width,
          lineGap: 1
        });
      }
      this.y = top + height + 6;
    });
  }

  drawSectionBar(label) {
    const width = this.contentWidth();
    this.document.rect(PAGE_MARGIN, this.y, width, 27).fillAndStroke(COLORS.panel, COLORS.softBorder);
    this.document
      .font("Helvetica-Bold")
      .fontSize(7)
      .fillColor(COLORS.text)
      .text(label, PAGE_MARGIN + 10, this.y + 10, {
        width: width - 20,
        lineBreak: false,
        characterSpacing: 0.5
      });
    this.y += 27;
  }

  drawSectionHeading(kicker, title, trailing) {
    const width = this.contentWidth();
    this.document
      .font("Helvetica-Bold")
      .fontSize(6.3)
      .fillColor(COLORS.muted)
      .text(kicker, PAGE_MARGIN, this.y, {
        width,
        lineBreak: false,
        characterSpacing: 0.8
      });
    this.document
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor(COLORS.text)
      .text(title, PAGE_MARGIN, this.y + 11, { width: width - 100, lineBreak: false });
    if (trailing) {
      this.document
        .font("Helvetica-Bold")
        .fontSize(7)
        .fillColor(COLORS.muted)
        .text(trailing, PAGE_MARGIN + width - 100, this.y + 12, {
          width: 100,
          align: "right",
          lineBreak: false
        });
    }
    this.y += 35;
  }

  drawEmptyState(message) {
    const width = this.contentWidth();
    this.document
      .roundedRect(PAGE_MARGIN, this.y, width, 42, 4)
      .fillAndStroke(COLORS.panel, COLORS.border);
    this.document
      .font("Helvetica-Bold")
      .fontSize(7.5)
      .fillColor(COLORS.muted)
      .text(message, PAGE_MARGIN + 12, this.y + 16, {
        width: width - 24,
        align: "center",
        lineBreak: false,
        ellipsis: true
      });
    this.y += 54;
  }

  textHeight(value, width, size) {
    this.document.font("Helvetica").fontSize(size);
    return this.document.heightOfString(cleanText(value), { width, lineGap: 1 });
  }

  contentWidth() {
    return this.document.page.width - PAGE_MARGIN * 2;
  }

  addPageFooters() {
    const range = this.document.bufferedPageRange();
    for (let index = range.start; index < range.start + range.count; index += 1) {
      this.document.switchToPage(index);
      const width = this.document.page.width - PAGE_MARGIN * 2;
      const footerY = this.document.page.height - 34;
      this.document
        .strokeColor(COLORS.softBorder)
        .lineWidth(0.6)
        .moveTo(PAGE_MARGIN, footerY - 8)
        .lineTo(PAGE_MARGIN + width, footerY - 8)
        .stroke();
      this.document
        .font("Helvetica")
        .fontSize(6.5)
        .fillColor(COLORS.muted)
        .text("Sakamoto Convenience Store", PAGE_MARGIN, footerY, {
          width: width / 2,
          lineBreak: false
        });
      this.document
        .font("Helvetica")
        .fontSize(6.5)
        .fillColor(COLORS.muted)
        .text("Page " + (index - range.start + 1) + " of " + range.count, PAGE_MARGIN + width / 2, footerY, {
          width: width / 2,
          align: "right",
          lineBreak: false
        });
    }
  }
}

function receivingReportsPdfFilename(reports) {
  if (reports.length === 1) {
    const number = safeFilenamePart(reports[0]?.transfer?.transferNumber || "Report");
    return "Receiving_Report_" + number + ".pdf";
  }
  const date = new Date();
  const stamp = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("");
  return "Receiving_Reports_" + reports.length + "_" + stamp + ".pdf";
}

function safeFilenamePart(value) {
  return String(value || "")
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "Report";
}

function pdfStatusStyle(status) {
  const value = String(status || "").toLowerCase();
  if (/reject|issue|damage|missing/.test(value)) {
    return { text: COLORS.danger, background: COLORS.dangerBg, border: "#fecaca" };
  }
  if (/partial|not fully/.test(value)) {
    return { text: COLORS.warning, background: COLORS.warningBg, border: "#f2d39a" };
  }
  return { text: COLORS.success, background: COLORS.successBg, border: "#b9dfc8" };
}

function formatDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return cleanText(value);
  return new Intl.DateTimeFormat("en-PH", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Manila"
  }).format(date);
}

function formatQuantity(value) {
  const number = Number(value || 0);
  return Number.isInteger(number) ? String(number) : number.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}

function evidenceImageHeight(count) {
  if (count <= 1) return 150;
  if (count === 2) return 118;
  return 92;
}

function cleanText(value) {
  return String(value === undefined || value === null ? "" : value)
    .replace(/\u00a0/g, " ")
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/→/g, "->")
    .replace(/•/g, "|")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

module.exports = {
  createReceivingReportsPdf,
  renderReceivingReportsPdf,
  receivingReportsPdfFilename
};
