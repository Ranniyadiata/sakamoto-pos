const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("transfer rows open a dedicated receiving page instead of the details modal", function () {
  const listPage = read("assets/js/transfer-orders-list-page.js");

  assert.match(listPage, /openTransferReceivingPage\(order\)/);
  assert.match(listPage, /transfer-receiving\.html\?id=/);
  assert.match(listPage, /window\.location\.href/);
});

test("Owner and Manager receiving pages reuse their existing inventory workspace shells", function () {
  const owner = read("views/owner/inventory/transfer-receiving.html");
  const manager = read("views/manager/inventory-management/transfer-receiving.html");
  const ownerNav = read("views/owner/assets/owner-nav.js");
  const managerNav = read("views/manager/assets/manager-nav.js");

  assert.match(owner, /data-owner-layout/);
  assert.match(owner, /owner-nav\.js/);
  assert.match(manager, /data-manager-layout/);
  assert.match(manager, /manager-nav\.js/);
  [owner, manager].forEach(function (page) {
    assert.match(page, /role-workspace\.css/);
    assert.match(page, /transfer-orders-list\.css/);
    assert.match(page, /transfer-receiving-page\.css/);
    assert.match(page, /transfer-receiving-page\.js/);
    assert.match(page, /receiving-confirm-modal-1/);
    assert.match(page, /assets\/js\/api\.js/);
  });
  assert.match(ownerNav, /"inventory\/transfer-items\.html": \[[^\]]*"inventory\/transfer-receiving\.html"/);
  assert.match(managerNav, /"inventory-management\/transfer-items\.html": \[[^\]]*"inventory-management\/transfer-receiving\.html"/);
});

test("dedicated receiving page preserves master-detail selection, permissions, validation, and APIs", function () {
  const page = read("assets/js/transfer-receiving-page.js");

  assert.match(page, /data-master-item/);
  assert.match(page, /data-detail-panel/);
  assert.match(page, /selectItem\(itemButton\.dataset\.itemKey\)/);
  assert.match(page, /data-save-item/);
  assert.match(page, /nextPendingItem/);
  assert.match(page, /draft\.saved = true/);
  assert.match(page, /collectStagedItems/);
  assert.match(page, /Click Save Item for/);
  assert.match(page, /data-progress-label/);
  assert.match(page, /Good Quantity/);
  assert.match(page, /Damaged Quantity/);
  assert.match(page, /Missing Quantity/);
  assert.match(page, /Issue Reason/);
  assert.match(page, /data-evidence/);
  assert.match(page, /must equal the remaining quantity/);
  assert.match(page, /Enter an issue reason for every damaged or missing item/);
  assert.match(page, /Add at least one photo when damaged or missing quantities are reported/);
  assert.match(page, /canReceiveOrder/);
  assert.match(page, /destination_store_id/);
  assert.match(page, /receiveTransferOrder\(transferId, \{ items \}\)/);
  assert.match(page, /cancelTransferOrder\(transferId\)/);
  assert.match(page, /updateTransferOrderStatus\(transferId, "rejected"\)/);
});

test("Receiving Inspection supports up to three removable photo previews per item", function () {
  const page = read("assets/js/transfer-receiving-page.js");
  const styles = read("assets/css/transfer-receiving-page.css");

  assert.match(page, /MAX_EVIDENCE_FILES = 3/);
  assert.match(page, /MAX_EVIDENCE_BYTES = 5 \* 1024 \* 1024/);
  assert.match(page, /type="file"[^>]*multiple data-evidence/);
  assert.match(page, /Accepted: JPG, JPEG, PNG, WEBP/);
  assert.match(page, /Maximum: 3 photos \(5 MB each\)/);
  assert.match(page, /Required only when damaged or missing items are reported/);
  assert.match(page, /data-evidence-preview-list/);
  assert.match(page, /data-remove-evidence/);
  assert.match(page, /of 3 photos selected/);
  assert.match(page, /You can upload up to 3 photos per item/);
  assert.match(page, /is larger than 5 MB/);
  assert.match(page, /evidence = await Promise\.all/);
  assert.doesNotMatch(page, /draft\.evidenceFile\b/);
  assert.match(styles, /\.photo-evidence-previews\s*\{[^}]*grid-template-columns:\s*repeat\(3,/s);
  assert.match(styles, /\.photo-evidence-preview img\s*\{[^}]*object-fit:\s*cover/s);
});

test("receiving page follows inventory detail card styling and has an attached totals bar", function () {
  const styles = read("assets/css/transfer-receiving-page.css");
  const page = read("assets/js/transfer-receiving-page.js");

  assert.match(styles, /\.transfer-receiving-page\s*\{[^}]*max-width:\s*1040px/s);
  assert.match(styles, /\.transfer-receiving-shell\s*\{[^}]*border:\s*1px solid #dde1e6[^}]*border-radius:\s*8px[^}]*box-shadow:/s);
  assert.match(styles, /\.transfer-receiving-topbar\s*\{[^}]*min-height:\s*58px/s);
  assert.match(styles, /\.transfer-receiving-workspace\s*\{[^}]*grid-template-columns:/s);
  assert.match(styles, /\.transfer-master-list\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(styles, /\.transfer-detail-panel\s*\{[^}]*min-height:\s*520px/s);
  assert.match(styles, /\.transfer-receiving-footer\s*\{[^}]*position:\s*static[^}]*border-top:\s*1px solid #dde1e6[^}]*box-shadow:\s*none/s);
  assert.match(page, /shell\.insertAdjacentHTML\("beforeend"/);
  assert.doesNotMatch(page, /receivingPage\.insertAdjacentHTML\("beforeend"/);
  assert.match(page, /Total Good/);
  assert.match(page, /Total Damaged/);
  assert.match(page, /Total Missing/);
  assert.match(page, /Total Remaining/);
  assert.match(page, /data-save-receive/);
  assert.match(page, /class="transfer-receiving-footer-actions" aria-label="Transfer order actions"/);
  assert.doesNotMatch(page, /class="transfer-receiving-actions"/);
  assert.match(page, /transfer-receiving-footer-actions[\s\S]*data-cancel-transfer[\s\S]*data-reject-transfer[\s\S]*data-save-receive/);
  assert.equal((page.match(/data-save-receive>Save Receive/g) || []).length, 1);
  assert.equal((page.match(/data-cancel-transfer>Cancel Transfer/g) || []).length, 1);
  assert.equal((page.match(/data-reject-transfer>Reject/g) || []).length, 1);
});

test("Save Receive uses the shared confirmation modal with summary, loading, and result states", function () {
  const page = read("assets/js/transfer-receiving-page.js");
  const styles = read("assets/css/transfer-receiving-page.css");
  const saveFlow = page.slice(
    page.indexOf("async function saveReceivingInspection"),
    page.indexOf("async function cancelTransfer")
  );

  assert.match(page, /class="transfer-action-dialog" data-receiving-action-dialog/);
  assert.match(page, /class="transfer-action-card" role="dialog" aria-modal="true"/);
  assert.match(page, /Receiving Inspection Summary/);
  assert.match(page, /Good Items: /);
  assert.match(page, /Damaged Items: /);
  assert.match(page, /Missing Items: /);
  assert.match(page, /Are you sure you want to save this receiving inspection\? This action will finalize the inspection results\./);
  assert.match(page, /class="secondary-button" type="button" data-close-receiving-action>Cancel/);
  assert.match(page, /data-confirm-save-receive/);
  assert.match(page, /data-receive-save-spinner hidden/);
  assert.match(page, /label\.textContent = saving \? \(savingLabel \|\| "Saving\.\.\."\) : \(idleLabel \|\| "Save Receive"\)/);
  assert.match(page, /button\.disabled = saving/);
  assert.match(page, /closeReceivingActionDialog\(false\)[\s\S]*await loadOrder\(\)[\s\S]*openReceivingResultDialog/);
  assert.match(page, /"Inspection Saved"/);
  assert.match(page, /"Unable to Save Inspection"/);
  assert.doesNotMatch(saveFlow, /window\.(?:alert|confirm)\(/);
  assert.match(styles, /\.transfer-receiving-page \.transfer-action-spinner\s*\{[^}]*animation:\s*transferReceivingSpin/s);
});

test("desktop Transfer Items use compact identity-and-status cards without quantity rows", function () {
  const styles = read("assets/css/transfer-receiving-page.css");
  const page = read("assets/js/transfer-receiving-page.js");
  const desktopStart = styles.indexOf("@media (min-width: 901px)");
  const detailStart = styles.indexOf(".transfer-detail-panel", desktopStart);
  const desktopMasterStyles = styles.slice(desktopStart, detailStart);
  const masterStart = page.indexOf("function renderMasterItem");
  const detailPanelStart = page.indexOf("function renderDetailPanel", masterStart);
  const masterMarkup = page.slice(masterStart, detailPanelStart);

  assert.match(desktopMasterStyles, /\.transfer-master-item\s*\{[^}]*min-height:\s*54px/s);
  assert.match(desktopMasterStyles, /\.transfer-master-quantities\s*\{[^}]*display:\s*none !important/s);
  assert.match(desktopMasterStyles, /\.transfer-master-status\s*\{[^}]*grid-column:\s*3[^}]*grid-row:\s*1/s);
  assert.match(desktopMasterStyles, /\.transfer-master-barcode-label\s*\{[^}]*display:\s*none/s);
  assert.match(desktopMasterStyles, /\.transfer-master-meta-separator,[\s\S]*\.transfer-master-category\s*\{[^}]*display:\s*inline/s);
  assert.match(masterMarkup, /transfer-master-indicator/);
  assert.match(masterMarkup, /transfer-master-meta-separator/);
  assert.match(masterMarkup, /&bull;/);
  assert.match(masterMarkup, /masterItemStatusLabel/);
  assert.match(page, /status && status\.className === "partial" \? "Partially Received"/);

  assert.match(page, /<div class="transfer-detail-metrics">/);
  assert.match(page, /Sent Quantity/);
  assert.match(page, /Remaining Quantity/);
  assert.match(page, /Good Quantity/);
  assert.match(page, /Damaged Quantity/);
  assert.match(page, /Missing Quantity/);
});

test("Transfer Items pagination uses the shared pagination UI and preserves item selection", function () {
  const page = read("assets/js/transfer-receiving-page.js");
  const styles = read("assets/css/transfer-receiving-page.css");

  assert.match(page, /class="table-footer table-pagination transfer-master-pagination"/);
  assert.match(page, /class="pager table-pagination-pager"/);
  assert.match(page, /class="table-pagination-button previous-page"/);
  assert.match(page, /class="table-pagination-button next-page"/);
  assert.match(page, /class="small-input page-input"/);
  assert.match(page, /class="rows-control table-pagination-size"/);
  assert.match(page, /class="rows-select"/);
  ["10", "25", "50", "100"].forEach(function (size) {
    assert.match(page, new RegExp('<option value="' + size + '">' + size + '<\\/option>'));
  });
  assert.match(page, /function renderMasterPage\(\)/);
  assert.match(page, /function showMasterPage\(pageNumber\)/);
  assert.match(page, /function ensureMasterItemPage\(key\)/);
  assert.match(page, /ensureMasterItemPage\(key\)/);
  assert.match(page, /captureSelectedDraft\(false\)/);
  assert.match(styles, /\.transfer-master-panel\s*\{[^}]*grid-template-rows:\s*auto minmax\(0,\s*1fr\) auto/s);
  assert.match(styles, /\.transfer-master-pagination\s*\{[^}]*flex-wrap:\s*nowrap !important/s);
  assert.match(styles, /\.transfer-master-pagination :where\(\.pager,[^}]*flex-wrap:\s*nowrap !important/s);
  assert.match(styles, /\.transfer-master-pagination \.table-pagination-pager\s*\{[^}]*width:\s*100%[^}]*flex-wrap:\s*nowrap !important/s);
  assert.match(styles, /\.transfer-master-pagination \.rows-select\s*\{[^}]*width:\s*56px !important[^}]*height:\s*32px !important[^}]*background-image:[^}]*appearance:\s*none/s);
  assert.match(styles, /\.owner-page\.owner-page \.transfer-master-pagination\.transfer-master-pagination \.rows-select\.rows-select,[\s\S]*text-align-last:\s*center !important[^}]*text-indent:\s*8px !important/s);
  assert.match(page, /data-master-pagination-total>of 1<\/span>',\s*'<label class="rows-control table-pagination-size">/);
});
