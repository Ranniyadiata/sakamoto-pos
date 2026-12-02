const REPORTABLE_SALE_STATUSES = ["Completed", "Paid", "Partially Refunded", "Refunded"];
const CLOSED_RECEIPT_STATUSES = REPORTABLE_SALE_STATUSES.concat(["Voided", "Cancelled"]);

function saleStatusPlaceholders() {
  return REPORTABLE_SALE_STATUSES.map(() => "?").join(",");
}

function receiptStatusPlaceholders() {
  return CLOSED_RECEIPT_STATUSES.map(() => "?").join(",");
}

function reportableSaleStatuses() {
  return REPORTABLE_SALE_STATUSES.slice();
}

function closedReceiptStatuses() {
  return CLOSED_RECEIPT_STATUSES.slice();
}

function lineMetrics(row, options) {
  const quantitySold = quantity(row.quantity);
  const quantityRefunded = Math.min(quantitySold, quantity(row.returned_quantity));
  const unitPrice = number(row.unit_price);
  const unitCost = number(row.unit_cost);
  const lineType = String(row.line_type || "").trim().toLowerCase();
  const isRedemption = lineType
    ? lineType === "redemption"
    : String(row.transaction_type || "").trim().toLowerCase() === "redemption";
  
  // Redemptions retain a reference price, but never contribute revenue or discounts.
  const grossSales = isRedemption ? 0 : quantitySold * unitPrice;
  const grossRefunds = isRedemption ? 0 : quantityRefunded * unitPrice;
  const transactionGross = number(row.transaction_gross);
  const discount = !isRedemption && transactionGross > 0
    ? number(row.discount_amount) * (grossSales / transactionGross)
    : 0;
  const refundedDiscount = !isRedemption && transactionGross > 0
    ? number(row.discount_amount) * (grossRefunds / transactionGross)
    : 0;
  const refunds = Math.max(0, grossRefunds - refundedDiscount);
  const netSales = grossSales - refunds - discount;
  const costOfGoods = Math.max(0, quantitySold - quantityRefunded) * unitCost;
  const grossProfit = netSales - costOfGoods;
  const taxProfile = options && options.taxProfile || taxProfileForTransaction(row, options && options.taxSettings);
  return {
    quantitySold,
    quantityRefunded,
    grossSales,
    refunds,
    discounts: discount,
    netSales,
    costOfGoods,
    grossProfit,
    margin: netSales ? (grossProfit / netSales) * 100 : 0,
    taxes: taxFromInclusiveNet(netSales, taxProfile)
  };
}

function finalizeFinancialRow(row) {
  row.itemsSold = quantity(row.itemsSold);
  row.itemsRefunded = quantity(row.itemsRefunded);
  row.grossSales = money(row.grossSales);
  row.refunds = money(row.refunds);
  row.discounts = money(row.discounts);
  row.netSales = money(row.grossSales - row.refunds - row.discounts);
  row.costOfGoods = money(row.costOfGoods);
  row.grossProfit = money(row.netSales - row.costOfGoods);
  row.margin = row.netSales ? money((row.grossProfit / row.netSales) * 100) : 0;
  row.taxes = money(row.taxes);
  return row;
}

function taxFromInclusiveNet(netSales, taxProfile) {
  const profile = normalizeTaxProfile(taxProfile);
  const rate = number(profile.taxRate);
  const taxType = String(profile.taxType || "").trim().toLowerCase().replace(/\s+/g, "-");
  const status = String(profile.taxStatus || "").trim().toLowerCase();
  if (taxType !== "vat" || rate <= 0 || status === "exempt" || status === "inactive") return 0;
  return money(number(netSales) - number(netSales) / (1 + rate / 100));
}

function taxProfileForTransaction(row, taxSettings) {
  const settings = objectValue(taxSettings);
  const storeId = String(row && (row.store_id || row.storeId || row.branch_id || row.branchId) || "").trim();
  const storeProfiles = objectValue(settings.storeProfiles || settings.branchProfiles);
  if (storeId && hasTaxProfileSignal(storeProfiles[storeId])) return normalizeTaxProfile(storeProfiles[storeId]);
  if (hasTaxProfileSignal(settings)) return normalizeTaxProfile(settings);
  const storedProfile = parseJsonObject(row && (row.tax_profile_json || row.taxProfile || row.tax_profile));
  if (hasTaxProfileSignal(storedProfile)) return normalizeTaxProfile(storedProfile);
  return defaultTaxProfile();
}

function normalizeTaxProfile(profile) {
  const source = objectValue(profile);
  const fallback = defaultTaxProfile();
  return {
    taxType: String(source.taxType || fallback.taxType),
    taxRate: String(source.taxRate ?? fallback.taxRate),
    tinNumber: String(source.tinNumber || ""),
    vatRegistrationNumber: String(source.vatRegistrationNumber || ""),
    taxStatus: String(source.taxStatus || fallback.taxStatus)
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

function hasTaxProfileSignal(profile) {
  const source = objectValue(profile);
  return Object.prototype.hasOwnProperty.call(source, "taxType") ||
    Object.prototype.hasOwnProperty.call(source, "taxRate") ||
    Object.prototype.hasOwnProperty.call(source, "taxStatus");
}

function parseJsonObject(value) {
  if (!value) return {};
  if (typeof value === "object" && !Array.isArray(value)) return value;
  try {
    return objectValue(JSON.parse(String(value)));
  } catch (error) {
    return {};
  }
}

function objectValue(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function number(value) {
  const result = Number(value || 0);
  return Number.isFinite(result) ? result : 0;
}

function quantity(value) {
  return Math.round(number(value) * 1000) / 1000;
}

function money(value) {
  return Math.round((number(value) + Number.EPSILON) * 100) / 100;
}

module.exports = {
  closedReceiptStatuses,
  defaultTaxProfile,
  finalizeFinancialRow,
  lineMetrics,
  money,
  quantity,
  receiptStatusPlaceholders,
  reportableSaleStatuses,
  saleStatusPlaceholders,
  taxFromInclusiveNet,
  taxProfileForTransaction
};
