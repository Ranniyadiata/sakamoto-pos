const pool = require("../config/database");
const { ensureTransferOrderTables } = require("./databaseSchemaService");
const { listStores } = require("./storeService");
const { accessibleStoreIds, hasAllBranchAccess } = require("../utils/storeAccess");
const { httpError } = require("../utils/httpError");

const REPORT_STATUSES = ["partially_received", "completed", "completed_with_issues", "resolved", "rejected"];
const PAGE_SIZES = new Set([10, 25, 50, 100]);
const REPORT_DATE_SQL = "COALESCE(transfer_orders.received_date, transfer_orders.updated_at, transfer_orders.transfer_date, transfer_orders.created_at)";
const SORT_COLUMNS = {
  receivedDate: REPORT_DATE_SQL,
  transferNumber: "transfer_orders.order_number",
  transferDate: "COALESCE(transfer_orders.transfer_date, DATE(transfer_orders.created_at))",
  fromBranch: "transfer_orders.source_store_name",
  toBranch: "transfer_orders.destination_store_name",
  receivedBy: "transfer_orders.received_by",
  status: "transfer_orders.status"
};

async function listReceivingReports(query, user) {
  assertOwner(user);
  await ensureTransferOrderTables();
  const stores = await listStores(user);
  const pagination = normalizePagination(query || {});
  const filters = ["transfer_orders.status IN (" + REPORT_STATUSES.map(function () { return "?"; }).join(", ") + ")"];
  const params = REPORT_STATUSES.slice();
  applyActiveStoreScope(filters, params, stores);
  applyReportFilters(filters, params, query || {});
  const where = "WHERE " + filters.join(" AND ");

  const [[countRow]] = await pool.execute(
    `SELECT COUNT(*) AS total
     FROM transfer_orders
     ${where}`,
    params
  );
  const total = Number(countRow?.total || 0);
  const [rows] = await pool.execute(
    `SELECT transfer_orders.id,
            transfer_orders.order_number,
            transfer_orders.transfer_date,
            transfer_orders.source_store_id,
            transfer_orders.source_store_name,
            transfer_orders.destination_store_id,
            transfer_orders.destination_store_name,
            transfer_orders.created_by,
            transfer_orders.received_by,
            transfer_orders.received_date,
            transfer_orders.status,
            transfer_orders.created_at,
            transfer_orders.updated_at,
            COALESCE(item_totals.total_quantity, 0) AS total_quantity,
            COALESCE(item_totals.good_quantity, 0) AS good_quantity,
            COALESCE(item_totals.damaged_quantity, 0) AS damaged_quantity,
            COALESCE(item_totals.missing_quantity, 0) AS missing_quantity
     FROM transfer_orders
     LEFT JOIN (
       SELECT transfer_order_id,
              SUM(quantity) AS total_quantity,
              SUM(received_quantity) AS good_quantity,
              SUM(damaged_quantity) AS damaged_quantity,
              SUM(missing_quantity) AS missing_quantity
       FROM transfer_order_items
       GROUP BY transfer_order_id
     ) item_totals ON item_totals.transfer_order_id = transfer_orders.id
     ${where}
     ${receivingReportOrderBy(query || {})}
     LIMIT ${pagination.pageSize} OFFSET ${pagination.offset}`,
    params
  );

  return {
    rows: rows.map(mapReceivingReportRow),
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pagination.pageSize))
    },
    filters: await listReceivingReportFilterOptions(stores)
  };
}

async function getReceivingReportDetail(identifier, user) {
  assertOwner(user);
  await ensureTransferOrderTables();
  const filters = [
    "(transfer_orders.id = ? OR transfer_orders.order_number = ?)",
    "transfer_orders.status IN (" + REPORT_STATUSES.map(function () { return "?"; }).join(", ") + ")"
  ];
  const params = [identifier, identifier].concat(REPORT_STATUSES);
  applyOwnerBranchAccess(filters, params, user);
  const [rows] = await pool.execute(
    `SELECT transfer_orders.*
     FROM transfer_orders
     WHERE ${filters.join(" AND ")}
     LIMIT 1`,
    params
  );
  const order = rows[0];
  if (!order) throw httpError(404, "Receiving report was not found.");

  const [itemRows] = await pool.execute(
    `SELECT transfer_order_items.id,
            transfer_order_items.product_id,
            transfer_order_items.item_name,
            transfer_order_items.quantity,
            transfer_order_items.received_quantity,
            transfer_order_items.damaged_quantity,
            transfer_order_items.missing_quantity,
            products.barcode,
            products.category,
            products.stock_unit
     FROM transfer_order_items
     LEFT JOIN products ON products.id = transfer_order_items.product_id
     WHERE transfer_order_items.transfer_order_id = ?
     ORDER BY transfer_order_items.id`,
    [order.id]
  );
  const [inspectionRows] = await pool.execute(
    `SELECT transfer_receiving_inspection_items.id,
            transfer_receiving_inspection_items.transfer_order_item_id,
            transfer_receiving_inspection_items.good_quantity,
            transfer_receiving_inspection_items.damaged_quantity,
            transfer_receiving_inspection_items.missing_quantity,
            transfer_receiving_inspection_items.issue_reason,
            transfer_receiving_inspection_items.evidence_path,
            transfer_receiving_inspection_items.resolution_status,
            transfer_receiving_inspection_items.resolution_notes,
            transfer_receiving_inspection_items.resolved_by,
            transfer_receiving_inspection_items.resolved_at,
            transfer_receiving_inspections.id AS inspection_id,
            transfer_receiving_inspections.inspected_by,
            transfer_receiving_inspections.inspection_notes,
            transfer_receiving_inspections.created_at AS inspected_at
     FROM transfer_receiving_inspection_items
     JOIN transfer_receiving_inspections
       ON transfer_receiving_inspections.id = transfer_receiving_inspection_items.inspection_id
     WHERE transfer_receiving_inspections.transfer_order_id = ?
     ORDER BY transfer_receiving_inspections.created_at, transfer_receiving_inspection_items.id`,
    [order.id]
  );
  const inspectionItemIds = inspectionRows.map(function (row) { return Number(row.id); }).filter(Boolean);
  let evidenceRows = [];
  if (inspectionItemIds.length) {
    [evidenceRows] = await pool.execute(
      `SELECT inspection_item_id, evidence_path, original_file_name, mime_type, file_size, created_at
       FROM transfer_receiving_inspection_evidence
       WHERE inspection_item_id IN (${inspectionItemIds.map(function () { return "?"; }).join(", ")})
       ORDER BY inspection_item_id, id`,
      inspectionItemIds
    );
  }
  const [timelineRows] = await pool.execute(
    `SELECT reason, notes, employee_name, store_name, created_at
     FROM inventory_history
     WHERE reference = ?
       AND (
         reason LIKE 'Transfer%'
         OR reason IN ('Receiving Saved', 'Damaged Quantity', 'Missing Quantity', 'Rejected Transfer', 'Cancelled Transfer')
       )
     ORDER BY created_at, id`,
    [order.order_number]
  );

  const evidenceByInspectionItem = new Map();
  evidenceRows.forEach(function (row) {
    const id = Number(row.inspection_item_id);
    if (!evidenceByInspectionItem.has(id)) evidenceByInspectionItem.set(id, []);
    evidenceByInspectionItem.get(id).push(mapEvidenceRow(row));
  });
  const inspectionsByOrderItem = new Map();
  inspectionRows.forEach(function (row) {
    const id = Number(row.transfer_order_item_id);
    const evidence = evidenceByInspectionItem.get(Number(row.id)) || [];
    if (!evidence.length && row.evidence_path) evidence.push({ path: row.evidence_path, name: "", mimeType: "", fileSize: 0 });
    if (!inspectionsByOrderItem.has(id)) inspectionsByOrderItem.set(id, []);
    inspectionsByOrderItem.get(id).push({
      id: Number(row.id),
      inspectionId: Number(row.inspection_id),
      inspectedBy: row.inspected_by || "",
      inspectedAt: row.inspected_at,
      inspectionNotes: row.inspection_notes || "",
      goodQuantity: Number(row.good_quantity || 0),
      damagedQuantity: Number(row.damaged_quantity || 0),
      missingQuantity: Number(row.missing_quantity || 0),
      issueReason: row.issue_reason || "",
      evidence,
      resolutionStatus: row.resolution_status || "not_required",
      resolutionNotes: row.resolution_notes || "",
      resolvedBy: row.resolved_by || "",
      resolvedAt: row.resolved_at || null
    });
  });

  const transfer = mapReceivingReportRow(Object.assign({}, order, summarizeItemRows(itemRows)));
  return {
    transfer: Object.assign(transfer, {
      sender: order.created_by || "",
      receiver: order.received_by || "",
      notes: order.notes || "",
      referenceRequestNumber: order.reference_request_number || ""
    }),
    items: itemRows.map(function (row) {
      const quantity = Number(row.quantity || 0);
      const goodQuantity = Number(row.received_quantity || 0);
      const damagedQuantity = Number(row.damaged_quantity || 0);
      const missingQuantity = Number(row.missing_quantity || 0);
      return {
        id: Number(row.id),
        productId: row.product_id == null ? null : Number(row.product_id),
        itemName: row.item_name || "",
        barcode: row.barcode || "",
        category: row.category || "",
        unit: row.stock_unit || " pcs",
        quantity,
        goodQuantity,
        damagedQuantity,
        missingQuantity,
        remainingQuantity: Math.max(0, quantity - goodQuantity - damagedQuantity - missingQuantity),
        inspections: inspectionsByOrderItem.get(Number(row.id)) || []
      };
    }),
    timeline: buildReceivingTimeline(order, timelineRows)
  };
}

function applyReportFilters(filters, params, query) {
  const startDate = clean(query.startDate || query.start_date || query.dateFrom || query.date_from);
  const endDate = clean(query.endDate || query.end_date || query.dateTo || query.date_to);
  const branchId = positiveInt(query.branchId || query.branch_id || query.storeId || query.store_id);
  const transferNumber = clean(query.transferNumber || query.transfer_number);
  const receivedBy = clean(query.receivedBy || query.received_by);
  const status = clean(query.status).toLowerCase();
  const search = clean(query.search);
  if (startDate) {
    filters.push("DATE(" + REPORT_DATE_SQL + ") >= ?");
    params.push(startDate);
  }
  if (endDate) {
    filters.push("DATE(" + REPORT_DATE_SQL + ") <= ?");
    params.push(endDate);
  }
  if (branchId) {
    filters.push("transfer_orders.destination_store_id = ?");
    params.push(branchId);
  }
  if (transferNumber) {
    filters.push("transfer_orders.order_number LIKE ?");
    params.push("%" + transferNumber + "%");
  }
  if (receivedBy) {
    filters.push("transfer_orders.received_by = ?");
    params.push(receivedBy);
  }
  if (status === "completed") {
    filters.push("transfer_orders.status IN ('completed', 'completed_with_issues', 'resolved')");
  } else if (status === "partial") {
    filters.push("transfer_orders.status = 'partially_received'");
  } else if (status === "rejected") {
    filters.push("transfer_orders.status = 'rejected'");
  }
  if (search) {
    const term = "%" + search + "%";
    filters.push(`(
      transfer_orders.order_number LIKE ?
      OR transfer_orders.source_store_name LIKE ?
      OR transfer_orders.destination_store_name LIKE ?
      OR transfer_orders.created_by LIKE ?
      OR transfer_orders.received_by LIKE ?
    )`);
    params.push(term, term, term, term, term);
  }
}

function applyOwnerBranchAccess(filters, params, user) {
  if (hasAllBranchAccess(user)) return;
  const storeIds = accessibleStoreIds(user);
  if (!storeIds.length) throw httpError(403, "No authorized branch is assigned to this Owner account.");
  filters.push("transfer_orders.destination_store_id IN (" + storeIds.map(function () { return "?"; }).join(", ") + ")");
  params.push(...storeIds);
}

function applyActiveStoreScope(filters, params, stores) {
  const storeIds = (stores || []).map(function (store) { return Number(store.id); })
    .filter(function (id) { return Number.isInteger(id) && id > 0; });
  if (!storeIds.length) {
    filters.push("1 = 0");
    return;
  }
  filters.push("transfer_orders.destination_store_id IN (" + storeIds.map(function () { return "?"; }).join(", ") + ")");
  params.push(...storeIds);
}

async function listReceivingReportFilterOptions(stores) {
  const accessFilters = [
    "transfer_orders.status IN (" + REPORT_STATUSES.map(function () { return "?"; }).join(", ") + ")"
  ];
  const accessParams = REPORT_STATUSES.slice();
  applyActiveStoreScope(accessFilters, accessParams, stores);
  const where = "WHERE " + accessFilters.join(" AND ");
  const [receiverRows] = await pool.execute(
    `SELECT DISTINCT transfer_orders.received_by AS name
     FROM transfer_orders
     ${where}
       AND transfer_orders.received_by IS NOT NULL
       AND transfer_orders.received_by <> ''
     ORDER BY transfer_orders.received_by`,
    accessParams
  );
  return {
    receivers: receiverRows.map(function (row) { return { name: row.name }; }),
    statuses: [
      { value: "completed", label: "Completed" },
      { value: "partial", label: "Partial" },
      { value: "rejected", label: "Rejected" }
    ]
  };
}

function mapReceivingReportRow(row) {
  const totalQuantity = Number(row.total_quantity || 0);
  const goodQuantity = Number(row.good_quantity || 0);
  const damagedQuantity = Number(row.damaged_quantity || 0);
  const missingQuantity = Number(row.missing_quantity || 0);
  const totalReceivedQuantity = goodQuantity + damagedQuantity;
  const accountedQuantity = totalReceivedQuantity + missingQuantity;
  return {
    id: Number(row.id),
    transferNumber: row.order_number || "",
    transferDate: row.transfer_date || row.created_at,
    fromBranchId: row.source_store_id == null ? null : Number(row.source_store_id),
    fromBranch: row.source_store_name || "",
    toBranchId: row.destination_store_id == null ? null : Number(row.destination_store_id),
    toBranch: row.destination_store_name || "",
    sentBy: row.created_by || "",
    receivedBy: row.received_by || "",
    receivedDate: row.received_date || null,
    status: reportStatus(row.status),
    rawStatus: row.status || "",
    finalReceivingStatus: receivingStatusLabel(row.status),
    totalQuantity,
    sentQuantity: totalQuantity,
    goodQuantity,
    receivedQuantity: goodQuantity,
    damagedQuantity,
    missingQuantity,
    totalReceivedQuantity,
    accountedQuantity,
    remainingQuantity: Math.max(0, totalQuantity - goodQuantity - damagedQuantity - missingQuantity),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function summarizeItemRows(rows) {
  return (rows || []).reduce(function (summary, row) {
    summary.total_quantity += Number(row.quantity || 0);
    summary.good_quantity += Number(row.received_quantity || 0);
    summary.damaged_quantity += Number(row.damaged_quantity || 0);
    summary.missing_quantity += Number(row.missing_quantity || 0);
    return summary;
  }, { total_quantity: 0, good_quantity: 0, damaged_quantity: 0, missing_quantity: 0 });
}

function mapEvidenceRow(row) {
  return {
    path: row.evidence_path || "",
    name: row.original_file_name || "",
    mimeType: row.mime_type || "",
    fileSize: Number(row.file_size || 0),
    createdAt: row.created_at
  };
}

function buildReceivingTimeline(order, rows) {
  const timeline = (rows || []).map(function (row) {
    return {
      label: row.reason || "Transfer activity",
      notes: row.notes || "",
      performedBy: row.employee_name || "",
      branch: row.store_name || "",
      date: row.created_at
    };
  });
  if (!timeline.length) {
    timeline.push({
      label: "Transfer Created",
      notes: "Transfer order " + order.order_number + " was created.",
      performedBy: order.created_by || "",
      branch: order.source_store_name || "",
      date: order.created_at
    });
  }
  if (order.received_date && !timeline.some(function (entry) { return /receiv|complet/i.test(entry.label); })) {
    timeline.push({
      label: receivingStatusLabel(order.status),
      notes: "Final receiving status recorded.",
      performedBy: order.received_by || "",
      branch: order.destination_store_name || "",
      date: order.received_date
    });
  }
  return timeline.sort(function (a, b) {
    return new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime();
  });
}

function receivingReportOrderBy(query) {
  const sortBy = clean(query.sortBy || query.sort_by) || "receivedDate";
  const direction = clean(query.sortDir || query.sort_dir).toLowerCase() === "asc" ? "ASC" : "DESC";
  const column = SORT_COLUMNS[sortBy] || SORT_COLUMNS.transferDate;
  return "ORDER BY " + column + " " + direction + ", transfer_orders.id DESC";
}

function reportStatus(status) {
  if (status === "partially_received") return "Partial";
  if (status === "rejected") return "Rejected";
  return "Completed";
}

function receivingStatusLabel(status) {
  const labels = {
    partially_received: "Partially Received",
    completed: "Completed",
    completed_with_issues: "Completed with Issues",
    resolved: "Completed and Resolved",
    rejected: "Rejected"
  };
  return labels[status] || status || "";
}

function normalizePagination(query) {
  const requestedPage = positiveInt(query.page) || 1;
  const requestedSize = positiveInt(query.pageSize || query.page_size) || 10;
  const pageSize = PAGE_SIZES.has(requestedSize) ? requestedSize : 10;
  const page = Math.min(requestedPage, Math.floor(Number.MAX_SAFE_INTEGER / pageSize));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

function assertOwner(user) {
  if (String(user?.role || "").toLowerCase() !== "owner") {
    throw httpError(403, "Receiving Reports are available only to Owner users.");
  }
}

function positiveInt(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : 0;
}

function clean(value) {
  return String(value || "").trim();
}

module.exports = {
  getReceivingReportDetail,
  listReceivingReports
};
