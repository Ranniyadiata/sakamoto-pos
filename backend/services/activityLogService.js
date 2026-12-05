"use strict";

const crypto = require("crypto");
const PDFDocument = require("pdfkit");
const pool = require("../config/database");
const { accessibleStoreIds, hasAllBranchAccess } = require("../utils/storeAccess");
const { httpError } = require("../utils/httpError");

const activityModules = new Set([
  "Authentication & Security",
  "Branch Management",
  "Product Management",
  "Purchasing Management",
  "Inventory Management",
  "Supplier Management",
  "Refund & Receipt Management",
  "POS & Sales",
  "Cashier Operations",
  "Customer Accounts",
]);

const stockMovementActions = [
  "sale",
  "sales",
  "sale movement",
  "complete sale",
  "complete sale (discount used)",
  "refund",
  "refund movement",
  "receive item",
  "receive items",
  "transfer in",
  "transfer out",
  "production",
  "production movement"
];

let activityTablesPromise = null;

function ensureActivityLogTables() {
  if (!activityTablesPromise) {
    activityTablesPromise = initializeActivityLogTables().catch(function (error) {
      activityTablesPromise = null;
      throw error;
    });
  }
  return activityTablesPromise;
}

async function initializeActivityLogTables() {
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS activity_logs (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      request_id CHAR(36) NOT NULL,
      actor_user_id INT UNSIGNED DEFAULT NULL,
      actor_name VARCHAR(150) DEFAULT NULL,
      actor_role VARCHAR(50) DEFAULT NULL,
      module VARCHAR(100) NOT NULL,
      action VARCHAR(160) NOT NULL,
      record_type VARCHAR(100) DEFAULT NULL,
      record_id VARCHAR(120) DEFAULT NULL,
      branch_scope ENUM('global', 'branch', 'multi_branch', 'unknown') NOT NULL DEFAULT 'unknown',
      status ENUM('pending', 'success', 'failed') NOT NULL DEFAULT 'pending',
      request_method VARCHAR(10) NOT NULL,
      request_path VARCHAR(255) NOT NULL,
      summary VARCHAR(1000) DEFAULT NULL,
      before_json JSON DEFAULT NULL,
      after_json JSON DEFAULT NULL,
      detail_json JSON DEFAULT NULL,
      ip_address VARCHAR(64) DEFAULT NULL,
      user_agent VARCHAR(255) DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_activity_logs_request_id (request_id),
      INDEX idx_activity_logs_created (created_at, id),
      INDEX idx_activity_logs_actor_created (actor_user_id, created_at),
      INDEX idx_activity_logs_module_created (module, created_at),
      INDEX idx_activity_logs_record (record_type, record_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
  );
  await pool.execute(
    `CREATE TABLE IF NOT EXISTS activity_log_branches (
      activity_log_id BIGINT UNSIGNED NOT NULL,
      branch_id INT UNSIGNED NOT NULL,
      branch_name VARCHAR(150) DEFAULT NULL,
      PRIMARY KEY (activity_log_id, branch_id),
      INDEX idx_activity_log_branches_branch (branch_id, activity_log_id),
      CONSTRAINT fk_activity_log_branches_log
        FOREIGN KEY (activity_log_id) REFERENCES activity_logs(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
  );
}

async function beginActivityLog(event) {
  await ensureActivityLogTables();
  const requestId = event.requestId || crypto.randomUUID();
  const before = await readBeforeSnapshot(event.snapshot, event.recordId, event.recordIds);
  let scope = event.scope || (event.isGlobal ? "global" : "");
  if (event.action !== "Delete product from branch" && event.snapshot && event.snapshot.table === "products" &&
      before && Number(before.available_all_stores) === 1 &&
      !hasExplicitFalseAllStores(event.requestData)) {
    scope = "global";
  }
  const snapshotIds = event.action === "Delete product from branch"
    ? []
    : snapshotBranchIds(before, event.snapshot);
  const branchIds = scope === "global"
    ? []
    : positiveIds((event.branchIds || []).concat(snapshotIds));
  const branchNames = await resolveBranchNames(branchIds);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();
    const [result] = await connection.execute(
      `INSERT INTO activity_logs
       (request_id, actor_user_id, actor_name, actor_role, module, action, record_type, record_id,
        branch_scope, status, request_method, request_path, summary, before_json, after_json,
        detail_json, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        requestId,
        positiveId(event.actor && event.actor.id),
        safeString(event.actor && (event.actor.fullName || event.actor.full_name || event.actor.name || event.actor.username), 150),
        safeString(event.actor && event.actor.role, 50),
        event.module,
        event.action,
        safeString(event.recordType, 100),
        safeString(event.recordId || (event.recordIds || []).join(","), 120),
        branchScope(scope, branchIds),
        safeString(event.method, 10) || "UNKNOWN",
        safeString(event.path, 255) || "/",
        safeString(event.summary, 1000),
        encodeJson(before),
        encodeJson(sanitizeActivityData(event.requestData)),
        encodeJson(sanitizeActivityData(event.detail)),
        safeString(event.ipAddress, 64),
        safeString(event.userAgent, 255)
      ]
    );
    const logId = Number(result.insertId);
    if (branchIds.length) {
      const branchRows = branchIds.map(function (branchId) {
        return [
          logId,
          branchId,
          safeString(branchNames[branchId] || branchNames[String(branchId)], 150)
        ];
      });
      await connection.query(
        "INSERT INTO activity_log_branches (activity_log_id, branch_id, branch_name) VALUES ?",
        [branchRows]
      );
    }
    await connection.commit();
    return { id: logId, requestId, before, branchIds, branchNames, scope };
  } catch (error) {
    try {
      await connection.rollback();
    } catch (rollbackError) {
      console.error("[activity-logs] Unable to roll back pending audit record.", rollbackError);
    }
    if (error && error.code === "ER_DUP_ENTRY") {
      const [existingRows] = await connection.execute(
        "SELECT id FROM activity_logs WHERE request_id = ? LIMIT 1",
        [requestId]
      );
      if (existingRows.length) {
        return { id: Number(existingRows[0].id), requestId, before, branchIds, branchNames, scope, duplicate: true };
      }
    }
    throw error;
  } finally {
    connection.release();
  }
}

async function completeActivityLog(logId, outcome) {
  await ensureActivityLogTables();
  const status = outcome && outcome.status === "success" ? "success" : "failed";
  const branchIds = positiveIds(outcome && outcome.branchIds || []);
  const recordId = safeString(outcome && outcome.recordId, 120);
  const snapshotAfter = status === "success" && outcome && outcome.snapshot && recordId
    ? await readBeforeSnapshot(outcome.snapshot, recordId)
    : null;
  const after = snapshotAfter || sanitizeActivityData(outcome && outcome.after);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const actor = outcome && outcome.actor || null;
    await connection.execute(
      `UPDATE activity_logs
       SET status = ?, record_id = COALESCE(?, record_id),
           branch_scope = ?, summary = COALESCE(?, summary),
           after_json = ?, detail_json = ?, updated_at = CURRENT_TIMESTAMP
           , actor_user_id = COALESCE(?, actor_user_id),
           actor_name = COALESCE(?, actor_name), actor_role = COALESCE(?, actor_role)
       WHERE id = ? AND status = 'pending'`,
      [
        status,
        recordId,
        branchScope(outcome && outcome.scope, branchIds),
        safeString(outcome && outcome.summary, 1000),
        encodeJson(after),
        encodeJson(sanitizeActivityData(outcome && outcome.detail)),
        positiveId(actor && actor.id),
        safeString(actor && (actor.fullName || actor.full_name || actor.name), 150) || null,
        safeString(actor && actor.role, 50) || null,
        logId
      ]
    );
    if (branchIds.length) {
      const initialBranchIds = positiveIds(outcome && outcome.initialBranchIds).sort(function (a, b) { return a - b; });
      const requestedIds = branchIds.slice().sort(function (a, b) { return a - b; });
      const branchSetUnchanged = JSON.stringify(initialBranchIds) === JSON.stringify(requestedIds);
      let names;
      if (branchSetUnchanged) {
        names = outcome && outcome.initialBranchNames || {};
      } else {
        const [existingRows] = await connection.execute(
          "SELECT branch_id, branch_name FROM activity_log_branches WHERE activity_log_id = ?",
          [logId]
        );
        const existingIds = existingRows.map(function (row) { return Number(row.branch_id); }).sort(function (a, b) { return a - b; });
        names = await resolveBranchNames(branchIds, connection);
        existingRows.forEach(function (row) {
          if (!names[row.branch_id] && row.branch_name) names[row.branch_id] = row.branch_name;
        });
        if (JSON.stringify(existingIds) !== JSON.stringify(requestedIds)) {
          await connection.execute("DELETE FROM activity_log_branches WHERE activity_log_id = ?", [logId]);
        }
      }
      const branchRows = branchIds.map(function (branchId) {
        return [logId, branchId, safeString(names[branchId], 150) || null];
      });
      if (branchRows.length && !branchSetUnchanged) {
        await connection.query(
          "INSERT INTO activity_log_branches (activity_log_id, branch_id, branch_name) VALUES ? " +
            "ON DUPLICATE KEY UPDATE branch_name = COALESCE(VALUES(branch_name), branch_name)",
          [branchRows]
        );
      }
    } else {
      await connection.execute("DELETE FROM activity_log_branches WHERE activity_log_id = ?", [logId]);
    }
    await connection.commit();
  } catch (error) {
    try {
      await connection.rollback();
    } catch (rollbackError) {
      console.error("[activity-logs] Unable to roll back audit completion.", rollbackError);
    }
    throw error;
  } finally {
    connection.release();
  }
}

async function listActivityLogs(filters, user) {
  await ensureActivityLogTables();
  const options = normalizeFilters(filters || {});
  const allowedIds = accessibleStoreIds(user || {});
  const unrestricted = hasAllBranchAccess(user || {});
  if (options.storeId && !unrestricted && !allowedIds.includes(options.storeId)) {
    throw httpError(403, "You do not have access to the selected branch.");
  }
  const where = [];
  const params = [];
  where.push("NOT (al.request_method = 'GET' AND al.request_path = '/api/cashier/shift-summary/report')");
  where.push("al.module <> 'Notifications & Reports'");
  where.push("(al.record_type <> 'shift summary authorization' OR " +
    "(al.status = 'success' AND activity_authorization.id IS NOT NULL))");
  if (options.startDate) {
    where.push("al.created_at >= ?");
    params.push(options.startDate + " 00:00:00");
  }
  if (options.endDate) {
    where.push("al.created_at < DATE_ADD(?, INTERVAL 1 DAY)");
    params.push(options.endDate + " 00:00:00");
  }
  if (options.module) {
    where.push("al.module = ?");
    params.push(options.module);
  }
  if (options.activityIds.length) {
    where.push("al.id IN (" + options.activityIds.map(function () { return "?"; }).join(",") + ")");
    params.push.apply(params, options.activityIds);
  }
  if (options.excludeStockMovements) {
    where.push("LOWER(TRIM(al.action)) NOT IN (" + stockMovementActions.map(function () { return "?"; }).join(",") + ")");
    params.push.apply(params, stockMovementActions);
  }
  if (options.storeId) {
    where.push("((al.record_type = 'shift summary authorization' AND activity_authorization.store_id = ?) OR " +
      "((al.record_type <> 'shift summary authorization' OR activity_authorization.store_id IS NULL) " +
      "AND (al.branch_scope = 'global' OR EXISTS (SELECT 1 FROM activity_log_branches sf WHERE sf.activity_log_id = al.id AND sf.branch_id = ?))))");
    params.push(options.storeId, options.storeId);
  }
  if (!unrestricted) {
    if (allowedIds.length) {
      const allowedPlaceholders = allowedIds.map(function () { return "?"; }).join(",");
      where.push("((al.record_type = 'shift summary authorization' AND activity_authorization.store_id IN (" +
        allowedPlaceholders + ")) OR ((al.record_type <> 'shift summary authorization' OR activity_authorization.store_id IS NULL) " +
        "AND (al.branch_scope = 'global' OR EXISTS (SELECT 1 FROM activity_log_branches sf WHERE sf.activity_log_id = al.id AND sf.branch_id IN (" +
        allowedPlaceholders + "))) " +
        "AND NOT EXISTS (SELECT 1 FROM activity_log_branches hidden WHERE hidden.activity_log_id = al.id AND hidden.branch_id NOT IN (" +
        allowedPlaceholders + "))))");
      params.push.apply(params, allowedIds);
      params.push.apply(params, allowedIds);
      params.push.apply(params, allowedIds);
    } else {
      where.push("al.branch_scope = 'global'");
    }
  }
  if (options.search) {
    const term = "%" + escapeLike(options.search) + "%";
    where.push(
      "(al.actor_name LIKE ? ESCAPE '\\\\' OR activity_actor.full_name LIKE ? ESCAPE '\\\\' " +
      "OR activity_actor.username LIKE ? ESCAPE '\\\\' OR al.module LIKE ? ESCAPE '\\\\' OR al.action LIKE ? ESCAPE '\\\\' " +
      "OR al.summary LIKE ? ESCAPE '\\\\' OR al.record_type LIKE ? ESCAPE '\\\\' OR al.record_id LIKE ? ESCAPE '\\\\' " +
      "OR al.request_path LIKE ? ESCAPE '\\\\' OR CAST(al.before_json AS CHAR) LIKE ? ESCAPE '\\\\' " +
      "OR CAST(al.after_json AS CHAR) LIKE ? ESCAPE '\\\\' OR CAST(al.detail_json AS CHAR) LIKE ? ESCAPE '\\\\' " +
      "OR EXISTS (SELECT 1 FROM activity_log_branches ss WHERE ss.activity_log_id = al.id AND ss.branch_name LIKE ? ESCAPE '\\\\'))"
    );
    params.push(term, term, term, term, term, term, term, term, term, term, term, term, term);
  }

  const whereSql = where.length ? " WHERE " + where.join(" AND ") : "";
  const fromSql = " FROM activity_logs al" +
    " LEFT JOIN users activity_actor ON activity_actor.id = al.actor_user_id" +
    " LEFT JOIN pos_authorization_audit_logs activity_authorization" +
    " ON al.record_type = 'shift summary authorization'" +
    " AND activity_authorization.id = CAST(al.record_id AS UNSIGNED)" +
    " AND activity_authorization.action_type = 'View Shift Summary'" +
    " AND activity_authorization.approved_by = al.actor_user_id" +
    " AND ABS(TIMESTAMPDIFF(SECOND, activity_authorization.created_at, al.created_at)) <= 5" +
    " LEFT JOIN users authorization_actor ON authorization_actor.id = activity_authorization.approved_by" +
    " LEFT JOIN stores authorization_store ON authorization_store.id = activity_authorization.store_id";
  const authorizationBranchVisibility = unrestricted
    ? "1 = 1"
    : allowedIds.length
      ? "activity_authorization.store_id IN (" + allowedIds.map(function () { return "?"; }).join(",") + ")"
      : "1 = 0";
  const branchDisplaySql = "COALESCE(NULLIF(b.branch_name, ''), " +
    "CASE WHEN b.branch_id = activity_authorization.store_id " +
    "THEN NULLIF(activity_authorization.store_name, '') END, " +
    "NULLIF(branch_store.name, ''), CONCAT('Branch ', b.branch_id))";
  const [[countRows]] = await pool.query(
    "SELECT COUNT(*) AS total" + fromSql + whereSql,
    params
  );
  const total = Number(countRows && countRows.total || 0);
  const offset = (options.page - 1) * options.pageSize;
  const [rows] = await pool.query(
    `SELECT al.*,
       COALESCE(NULLIF(TRIM(authorization_actor.full_name), ''), NULLIF(TRIM(authorization_actor.username), ''),
         NULLIF(TRIM(activity_authorization.approved_by_name), ''),
         NULLIF(TRIM(activity_actor.full_name), ''), NULLIF(TRIM(activity_actor.username), ''),
         CASE
           WHEN LOWER(TRIM(COALESCE(al.actor_name, ''))) = 'system' THEN 'System'
           WHEN NULLIF(TRIM(al.actor_name), '') IS NOT NULL
             AND LOWER(TRIM(al.actor_name)) <> LOWER(TRIM(COALESCE(al.actor_role, '')))
             AND LOWER(TRIM(al.actor_name)) NOT IN ('owner', 'manager', 'cashier')
             THEN TRIM(al.actor_name)
           ELSE 'Unknown user'
         END) AS resolved_actor_name,
       COALESCE(NULLIF(activity_authorization.approved_role, ''), al.actor_role) AS resolved_actor_role,
       CASE
         WHEN al.record_type = 'shift summary authorization' AND activity_authorization.store_id IS NOT NULL
           THEN CASE WHEN ${authorizationBranchVisibility}
             THEN COALESCE(NULLIF(activity_authorization.store_name, ''), authorization_store.name,
               CONCAT('Branch ', activity_authorization.store_id))
           END
         ELSE (SELECT GROUP_CONCAT(DISTINCT ${branchDisplaySql} ORDER BY ${branchDisplaySql} SEPARATOR ', ')
           FROM activity_log_branches b
           LEFT JOIN stores branch_store ON branch_store.id = b.branch_id
           WHERE b.activity_log_id = al.id` +
      (!unrestricted && allowedIds.length
        ? " AND b.branch_id IN (" + allowedIds.map(function () { return "?"; }).join(",") + ")"
        : "") +
      `)
       END AS branch_names` +
      fromSql + whereSql +
      `
     ORDER BY al.created_at DESC, al.id DESC
     LIMIT ? OFFSET ?`,
     (!unrestricted && allowedIds.length ? allowedIds : [])
       .concat(!unrestricted && allowedIds.length ? allowedIds : [], params, [options.pageSize, offset])
  );

  return {
    activities: rows.map(normalizeActivityRow),
    pagination: {
      page: options.page,
      pageSize: options.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / options.pageSize))
    }
  };
}

async function createActivityLogsPdf(filters, user) {
  const requestedIds = normalizeActivityIds(filters && (filters.activityIds || filters.activity_ids));
  const activities = await loadActivityLogsForPdf(filters || {}, user);
  const branchFilter = requestedIds.length
    ? ""
    : await activityLogPdfBranchFilter(filters || {});
  const buffer = await renderActivityLogsPdf(activities, requestedIds.length === 1, branchFilter);
  const activitySuffix = requestedIds.length === 1
    ? "-AUD-" + String(requestedIds[0]).padStart(4, "0")
    : "";
  return {
    buffer,
    filename: "activity-logs" + activitySuffix + "-" + new Date().toISOString().slice(0, 10) + ".pdf"
  };
}

async function activityLogPdfBranchFilter(filters) {
  const storeIdValue = filters.storeId || filters.store_id || "";
  if (!storeIdValue) return "All Branches";
  const storeId = positiveId(storeIdValue);
  if (!storeId) throw httpError(400, "Invalid branch filter.");
  const names = await resolveBranchNames([storeId]);
  return names[storeId] || "Branch " + storeId;
}

async function loadActivityLogsForPdf(filters, user) {
  const pageSize = 100;
  const firstPage = await listActivityLogs(Object.assign({}, filters, {
    page: 1,
    pageSize
  }), user);
  if (firstPage.pagination.total > 500) {
    throw httpError(400, "Narrow the filters to export no more than 500 activity records at a time.");
  }

  const activities = firstPage.activities.slice();
  for (let page = 2; page <= firstPage.pagination.totalPages; page += 1) {
    const result = await listActivityLogs(Object.assign({}, filters, { page, pageSize }), user);
    activities.push.apply(activities, result.activities);
  }
  activities.sort(function (left, right) {
    const leftTime = new Date(left.createdAt).getTime();
    const rightTime = new Date(right.createdAt).getTime();
    return (rightTime - leftTime) || (Number(right.id) - Number(left.id));
  });
  return activities;
}

function renderActivityLogsPdf(activities, singleActivity, branchFilter) {
  return new Promise(function (resolve, reject) {
    const margin = 36;
    const bottomMargin = 42;
    const doc = new PDFDocument({
      autoFirstPage: false,
      bufferPages: true,
      compress: true,
      size: "A4",
      layout: "landscape",
      margin,
      info: {
        Title: singleActivity ? "Activity Log Details" : "Activity Logs Report",
        Author: "Sakamoto Convenience Store",
        Subject: "Activity log export"
      }
    });
    const chunks = [];
    doc.on("data", function (chunk) { chunks.push(chunk); });
    doc.on("error", reject);
    doc.on("end", function () { resolve(Buffer.concat(chunks)); });

    let y = margin;
    let rowIndex = 0;
    const pageWidth = function () { return doc.page.width - margin * 2; };
    const pageBottom = function () { return doc.page.height - bottomMargin; };
    const textHeight = function (value, width, fontSize, font) {
      doc.font(font || "Helvetica").fontSize(fontSize);
      return Math.max(fontSize + 2, doc.heightOfString(pdfText(value), { width, fontSize, lineGap: 1 }));
    };
    const addRule = function (top) {
      doc.strokeColor("#dde1e6").lineWidth(0.7)
        .moveTo(margin, top).lineTo(margin + pageWidth(), top).stroke();
    };
    const activityId = function (activity) {
      return "#AUD-" + String(activity.id || "").padStart(4, "0");
    };
    const addPage = function (continuingActivity) {
      doc.addPage({ size: "A4", layout: "landscape", margin });
      y = margin;
      if (continuingActivity) {
        doc.font("Helvetica-Bold").fontSize(8).fillColor("#687280")
          .text("ACTIVITY LOGS - CONTINUED", margin, y, { width: pageWidth() });
        y += 14;
        doc.font("Helvetica-Bold").fontSize(9).fillColor("#20242a")
          .text(activityId(continuingActivity) + " | " + activityReferenceText(continuingActivity), margin, y, {
            width: pageWidth(),
            lineBreak: false,
            ellipsis: true
          });
        y += 14;
        if (branchFilter) {
          doc.font("Helvetica").fontSize(7).fillColor("#687280")
            .text("Branch filter: " + branchFilter, margin, y, { width: pageWidth() });
          y += 12;
        }
      } else {
        doc.font("Helvetica-Bold").fontSize(17).fillColor("#111827")
          .text(singleActivity ? "Activity Log Details" : "Activity Logs Report", margin, y, { width: pageWidth() });
        y += 23;
        doc.font("Helvetica").fontSize(8).fillColor("#687280")
          .text("Total exported records: " + activities.length, margin, y, { width: pageWidth() });
        doc.text("Generated: " + formatActivityPdfDate(new Date()), margin + pageWidth() / 2, y, {
          width: pageWidth() / 2,
          align: "right"
        });
        y += 13;
        if (branchFilter) {
          doc.font("Helvetica").fontSize(8).fillColor("#687280")
            .text("Branch filter: " + branchFilter, margin, y, { width: pageWidth() });
          y += 13;
        }
      }
      addRule(y);
      y += 14;
    };
    const ensureSpace = function (height, activity) {
      if (y + height <= pageBottom()) return false;
      addPage(activity);
      return true;
    };
    const drawActivityHeading = function (activity, index) {
      ensureSpace(28, activity);
      const label = singleActivity
        ? "ACTIVITY RECORD"
        : "ACTIVITY " + (index + 1) + " | " + activityReferenceText(activity);
      doc.roundedRect(margin, y, pageWidth(), 22, 3).fill("#fff1f3");
      doc.font("Helvetica-Bold").fontSize(8).fillColor("#20242a")
        .text(label, margin + 9, y + 6, { width: pageWidth() - 18, lineBreak: false, ellipsis: true });
      y += 30;
    };
    const drawMetadata = function (activity) {
      const role = formatActivityRole(activity.actorRole);
      const user = activity.actorName || "System";
      const branch = activity.branchScope === "global"
        ? "All Branches"
        : activity.branchNames || (activity.branchScope === "multi_branch" ? "Multiple branches" : "—");
      const pairs = [
        [["Date & Time", formatActivityPdfDate(activity.createdAt)], ["User and Role", user + (role ? " (" + role + ")" : "")]],
        [["Action", activity.action || "—"], ["Module", activity.module || "—"]],
        [["Branch", branch], ["Reference", activityReferenceText(activity)]],
        [["Activity ID", activityId(activity)], ["Status", activity.status || "—"]]
      ];
      const gap = 8;
      const cellWidth = (pageWidth() - gap) / 2;
      pairs.forEach(function (pair) {
        const values = pair.map(function (entry) {
          const valueHeight = textHeight(entry[1], cellWidth - 18, 8, "Helvetica");
          return Math.max(34, 8 + 8 + valueHeight + 7);
        });
        const height = Math.max.apply(Math, values);
        ensureSpace(height + 4, activity);
        pair.forEach(function (entry, columnIndex) {
          const x = margin + columnIndex * (cellWidth + gap);
          doc.roundedRect(x, y, cellWidth, height, 3).fillAndStroke("#f8f9fa", "#e6e9ee");
          doc.font("Helvetica-Bold").fontSize(6.5).fillColor("#687280")
            .text(pdfText(entry[0]).toUpperCase(), x + 9, y + 6, { width: cellWidth - 18 });
          doc.font("Helvetica").fontSize(8).fillColor("#20242a")
            .text(pdfText(entry[1]), x + 9, y + 16, { width: cellWidth - 18, lineGap: 1 });
        });
        y += height + 4;
      });
      y += 5;
    };
    const drawTableHeader = function (columns) {
      const height = 22;
      let x = margin;
      doc.rect(margin, y, pageWidth(), height).fill("#fff1f3");
      doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#333333");
      columns.forEach(function (column) {
        doc.text(pdfText(column.label), x + 6, y + 6, { width: column.width - 12, lineBreak: false, ellipsis: true });
        x += column.width;
      });
      y += height;
    };
    const drawTableRow = function (columns, values, height) {
      let x = margin;
      const fill = rowIndex++ % 2 ? "#ffffff" : "#fbfbfc";
      columns.forEach(function (column, index) {
        doc.rect(x, y, column.width, height).fillAndStroke(fill, "#e6e9ee");
        doc.font("Helvetica").fontSize(7.5).fillColor("#20242a")
          .text(pdfText(values[index]), x + 6, y + 5, {
            width: column.width - 12,
            height: height - 8,
            lineGap: 1
          });
        x += column.width;
      });
      y += height;
    };
    const drawTable = function (activity, title, columns, rows) {
      ensureSpace(52, activity);
      doc.font("Helvetica-Bold").fontSize(9).fillColor("#20242a")
        .text(pdfText(title), margin, y, { width: pageWidth() });
      y += 14;
      drawTableHeader(columns);

      rows.forEach(function (row) {
        const chunksByCell = row.map(splitPdfCell);
        const segmentCount = Math.max.apply(Math, chunksByCell.map(function (chunksForCell) { return chunksForCell.length; }));
        for (let segment = 0; segment < segmentCount; segment += 1) {
          const values = chunksByCell.map(function (chunksForCell) {
            return chunksForCell[segment] || "";
          });
          const heights = values.map(function (value, index) {
            return textHeight(value, columns[index].width - 12, 7.5, "Helvetica");
          });
          const height = Math.max(19, Math.max.apply(Math, heights) + 10);
          if (y + height > pageBottom()) {
            addPage(activity);
            doc.font("Helvetica-Bold").fontSize(8).fillColor("#20242a")
              .text(pdfText(title) + " (continued)", margin, y, { width: pageWidth() });
            y += 14;
            drawTableHeader(columns);
          }
          drawTableRow(columns, values, height);
        }
      });
      y += 12;
    };

    addPage(null);
    if (!activities.length) {
      doc.font("Helvetica").fontSize(9).fillColor("#687280")
        .text("No activity records matched the selected filters.", margin, y, { width: pageWidth() });
    }
    activities.forEach(function (activity, index) {
      if (index) y += 8;
      drawActivityHeading(activity, index);
      drawMetadata(activity);
      const changeRows = activityPdfChangeRows(activity);
      const changeColumns = [
        { label: "Field", width: 130 },
        { label: "Before", width: (pageWidth() - 130) / 2 },
        { label: "After", width: (pageWidth() - 130) / 2 }
      ];
      if (changeRows.length) drawTable(activity, "Changes Made", changeColumns, changeRows);

      const detailColumns = [
        { label: "Field", width: 170 },
        { label: "Value", width: pageWidth() - 170 }
      ];
      const detailRows = activityPdfDetailRows(activity);
      drawTable(activity, "Activity Details", detailColumns, detailRows.length
        ? detailRows
        : [["Details", "No additional details recorded."]]);
      addRule(y);
      y += 12;
    });
    doc.end();
  });
}

function activityPdfChangeRows(activity) {
  const before = activityPdfObject(activity.before);
  const after = activityPdfObject(activity.after);
  if (!Object.keys(before).length) return [];
  const keys = Array.from(new Set(Object.keys(before).concat(Object.keys(after))));
  const isDelete = /^delete\b/i.test(String(activity.action || "").trim());
  return keys.reduce(function (rows, key) {
    const hasBefore = Object.prototype.hasOwnProperty.call(before, key);
    const hasAfter = Object.prototype.hasOwnProperty.call(after, key);
    if (hasBefore && hasAfter && JSON.stringify(before[key]) === JSON.stringify(after[key])) return rows;
    if (!hasBefore && !hasAfter) return rows;
    rows.push([
      activityPdfFieldLabel(key),
      hasBefore ? activityPdfValue(before[key]) : "—",
      hasAfter ? activityPdfValue(after[key]) : isDelete ? "Deleted" : "—"
    ]);
    return rows;
  }, []);
}

function activityPdfDetailRows(activity) {
  const rows = [];
  if (activity.summary) rows.push(["Summary", activity.summary]);
  const details = omitActivityReasonFields(sanitizeActivityData(activity.detail));
  if (details && typeof details === "object") {
    const entries = Array.isArray(details)
      ? details.map(function (value, index) { return [String(index + 1), value]; })
      : Object.keys(details).map(function (key) { return [activityPdfFieldLabel(key), details[key]]; });
    entries.forEach(function (entry) {
      rows.push([entry[0], activityPdfValue(entry[1])]);
    });
  } else if (details !== null && details !== undefined) {
    rows.push(["Details", activityPdfValue(details)]);
  }
  return rows;
}

function activityPdfObject(value) {
  const sanitized = omitActivityReasonFields(sanitizeActivityData(value));
  if (Array.isArray(sanitized)) {
    return sanitized.reduce(function (result, item, index) {
      result[String(index + 1)] = item;
      return result;
    }, {});
  }
  return sanitized && typeof sanitized === "object" ? sanitized : {};
}

function omitActivityReasonFields(value) {
  if (Array.isArray(value)) return value.map(omitActivityReasonFields);
  if (!value || typeof value !== "object") return value;
  return Object.keys(value).reduce(function (result, key) {
    if (!/reason/i.test(key)) result[key] = omitActivityReasonFields(value[key]);
    return result;
  }, {});
}

function activityPdfFieldLabel(value) {
  return String(value || "").replace(/_/g, " ").replace(/\b\w/g, function (letter) {
    return letter.toUpperCase();
  });
}

function activityPdfValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  return typeof value === "object" ? JSON.stringify(value, null, 2) : String(value);
}

function activityReferenceText(activity) {
  const recordId = safeString(activity.recordId, 120);
  if (!recordId) return "—";
  const recordType = safeString(activity.recordType, 100);
  return (recordType ? recordType + " " : "") + "#" + recordId;
}

function formatActivityRole(value) {
  const role = safeString(value, 50).toLowerCase();
  return role ? role.charAt(0).toUpperCase() + role.slice(1) : "";
}

function formatActivityPdfDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-US", {
    timeZone: "Asia/Manila",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

function pdfText(value) {
  return String(value === null || value === undefined ? "" : value)
    .replace(/₱/g, "PHP ")
    .replace(/[–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\u2026/g, "...")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E\n]/g, "?");
}

function splitPdfCell(value) {
  const text = pdfText(value);
  if (text.length <= 180) return [text || "—"];
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + 180, text.length);
    if (end < text.length) {
      const boundary = text.lastIndexOf(" ", end);
      if (boundary > start + 40) end = boundary;
    }
    chunks.push(text.slice(start, end).trim() || " ");
    start = end;
    while (text[start] === " ") start += 1;
  }
  return chunks;
}

async function readBeforeSnapshot(snapshot, recordId, recordIds) {
  const ids = positiveIds(recordIds || []);
  if (!snapshot || (!recordId && !ids.length)) return null;
  const allowedTables = {
    stores: ["id", "name", "city", "province", "is_active"],
    store_configuration: ["section_key", "settings_json"],
    products: ["id", "name", "category", "price", "cost", "product_code", "in_stock", "is_available", "available_all_stores"],
    categories: ["id", "name", "is_active"],
    suppliers: ["id", "name", "is_active"],
    purchase_orders: ["id", "order_number", "store_id", "store_name", "status", "total_amount"],
    manual_purchases: ["id", "purchase_number", "store_id", "store_name", "purchase_date", "merchant_name", "notes", "subtotal", "status", "actual_purchase_id", "group_id", "purchase_list_id"],
    transfer_requests: ["id", "request_number", "source_store_id", "source_store_name", "requesting_store_id", "requesting_store_name", "status"],
    transfer_orders: ["id", "order_number", "source_store_id", "source_store_name", "destination_store_id", "destination_store_name", "status"],
    cashier_transactions: ["id", "reference_number", "store_id", "store_name", "transaction_type", "status", "amount_paid", "discount_amount"]
  };
  if (!Object.prototype.hasOwnProperty.call(allowedTables, snapshot.table)) return null;
  if (snapshot.table === "store_configuration") {
    try {
      const [rows] = await pool.execute(
        "SELECT settings_json FROM store_configuration WHERE section_key = ? LIMIT 1",
        [recordId]
      );
      const parsed = rows[0] ? parseJson(rows[0].settings_json) : {};
      return {
        settings: sanitizeActivityData(parsed && typeof parsed === "object" ? parsed : {})
      };
    } catch (error) {
      console.error("[activity-logs] Unable to capture configuration snapshot.", {
        section: safeString(recordId, 100),
        message: error && error.message || String(error)
      });
      return null;
    }
  }
  const columns = allowedTables[snapshot.table].map(function (column) { return "`" + column + "`"; }).join(", ");
  try {
    const [rows] = ids.length
      ? await pool.query(
        "SELECT " + columns + " FROM `" + snapshot.table + "` WHERE `" + (snapshot.keyColumn || "id") + "` IN (?)",
        [ids]
      )
      : await pool.execute(
        "SELECT " + columns + " FROM `" + snapshot.table + "` WHERE `" + (snapshot.keyColumn || "id") + "` = ? LIMIT 1",
        [recordId]
      );
    if (!rows[0]) return null;
    if (ids.length) {
      const safeRows = rows.map(function (row) { return sanitizeActivityData(row); });
      Object.defineProperty(safeRows, "__branch_ids", {
        value: rows.reduce(function (all, row) {
          return all.concat(snapshotBranchIds(row, snapshot));
        }, []),
        enumerable: false
      });
      return safeRows;
    }
    const safeRow = sanitizeActivityData(rows[0]);
    if (snapshot.table === "products") {
      try {
        const [storeRows] = await pool.execute(
          "SELECT store_id FROM product_stores WHERE product_id = ?",
          [recordId]
        );
        Object.defineProperty(safeRow, "__branch_ids", {
          value: storeRows.map(function (row) { return Number(row.store_id); }),
          enumerable: false
        });
      } catch (error) {
        console.error("[activity-logs] Unable to capture product branch associations.", {
          productId: recordId,
          message: error && error.message || String(error)
        });
      }
    }
    if (snapshot.table === "manual_purchases") {
      const [itemRows] = await pool.execute(
        `SELECT product_id, item_name, quantity, unit_cost
         FROM manual_purchase_items
         WHERE manual_purchase_id = ?
         ORDER BY id ASC`,
        [recordId]
      );
      safeRow.items = itemRows.map(function (item) {
        return sanitizeActivityData(item);
      });
    }
    return safeRow;
  } catch (error) {
    console.error("[activity-logs] Unable to capture before-value snapshot.", {
      table: snapshot.table,
      message: error && error.message || String(error)
    });
    return null;
  }
}

function normalizeFilters(filters) {
  const startDate = validDate(filters.startDate || filters.start_date);
  const endDate = validDate(filters.endDate || filters.end_date);
  if ((filters.startDate || filters.start_date) && !startDate) throw httpError(400, "Invalid activity start date.");
  if ((filters.endDate || filters.end_date) && !endDate) throw httpError(400, "Invalid activity end date.");
  if (startDate && endDate && startDate > endDate) throw httpError(400, "Activity start date must be before end date.");
  const module = safeString(filters.module, 100);
  if (module && !activityModules.has(module)) throw httpError(400, "Invalid activity module.");
  const storeIdValue = filters.storeId || filters.store_id || "";
  const storeId = storeIdValue ? positiveId(storeIdValue) : null;
  if (storeIdValue && !storeId) throw httpError(400, "Invalid branch filter.");
  return {
    startDate,
    endDate,
    module,
    storeId,
    activityIds: normalizeActivityIds(filters.activityIds || filters.activity_ids),
    excludeStockMovements: filters.excludeStockMovements === true ||
      String(filters.excludeStockMovements || filters.exclude_stock_movements || "").toLowerCase() === "true",
    search: safeString(filters.search, 120).trim(),
    page: Math.max(1, Math.min(100000, Math.trunc(Number(filters.page) || 1))),
    pageSize: Math.max(1, Math.min(100, Math.trunc(Number(filters.pageSize || filters.page_size) || 10)))
  };
}

function normalizeActivityRow(row) {
  const before = parseJson(row.before_json);
  let after = parseJson(row.after_json);
  const detail = parseJson(row.detail_json);
  if (!before && after && detail && JSON.stringify(after) === JSON.stringify(detail)) {
    after = null;
  }
  return {
    id: Number(row.id),
    requestId: row.request_id,
    actorUserId: row.actor_user_id === null ? null : Number(row.actor_user_id),
    actorName: row.resolved_actor_name || row.actor_name || "",
    actorRole: row.resolved_actor_role || row.actor_role || "",
    module: row.module,
    action: row.action,
    recordType: row.record_type || "",
    recordId: row.record_id || "",
    branchScope: row.branch_scope,
    branchNames: row.branch_names || "",
    status: row.status,
    method: row.request_method,
    path: row.request_path,
    summary: row.summary || "",
    before,
    after,
    detail,
    createdAt: row.created_at
  };
}

function sanitizeActivityData(value, depth) {
  const level = Number(depth) || 0;
  if (value === null || value === undefined || level > 6) return value === undefined ? null : value;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (Buffer.isBuffer(value)) return "[binary data omitted]";
  if (Array.isArray(value)) return value.slice(0, 100).map(function (item) {
    return sanitizeActivityData(item, level + 1);
  });
  if (typeof value !== "object") {
    if (typeof value === "string") return value.length > 500 ? value.slice(0, 500) + "…" : value;
    if (typeof value === "number" || typeof value === "boolean") return value;
    return null;
  }
  const safe = {};
  Object.keys(value).slice(0, 200).forEach(function (key) {
    if (isSensitiveKey(key)) return;
    safe[key] = sanitizeActivityData(value[key], level + 1);
  });
  return safe;
}

function snapshotBranchIds(before, snapshot) {
  if (!before || !snapshot) return [];
  if (Array.isArray(before)) return before.reduce(function (ids, row) {
    return ids.concat(snapshotBranchIds(row, snapshot));
  }, before.__branch_ids || []);
  const fields = snapshot.branchColumns || ["store_id", "source_store_id", "requesting_store_id", "destination_store_id"];
  return fields.reduce(function (ids, field) {
    const value = before[field];
    if (Array.isArray(value)) ids.push.apply(ids, value);
    else if (value !== null && value !== undefined) ids.push(value);
    return ids;
  }, []);
}

function hasExplicitFalseAllStores(value) {
  if (!value || typeof value !== "object") return false;
  const raw = value.availableAllStores === undefined ? value.available_all_stores : value.availableAllStores;
  return raw === false || raw === 0 || String(raw || "").toLowerCase() === "false";
}

async function resolveBranchNames(branchIds, executor) {
  const ids = positiveIds(branchIds || []);
  if (!ids.length) return {};
  const placeholders = ids.map(function () { return "?"; }).join(",");
  const [rows] = await (executor || pool).query(
    "SELECT id, name FROM stores WHERE id IN (" + placeholders + ")",
    ids
  );
  return rows.reduce(function (names, row) {
    names[Number(row.id)] = safeString(row.name, 150);
    return names;
  }, {});
}

function isSensitiveKey(key) {
  const normalized = String(key).replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
  const sensitiveParts = new Set([
    "password", "passwd", "pin", "otp", "token", "secret", "credential", "authorization", "cookie",
    "card", "card_number", "cardnumber", "cvv", "cvc", "track_data", "qr", "qrcode", "qr_payload",
    "base64", "image", "photo", "file", "evidence", "jwt", "session", "sessionid", "csrf", "nonce", "bearer"
  ]);
  return normalized.split(/[^a-z0-9]+/).some(function (part) { return sensitiveParts.has(part); });
}

function encodeJson(value) {
  if (value === null || value === undefined) return null;
  const serialized = JSON.stringify(value);
  return serialized.length > 30000 ? JSON.stringify({ truncated: true, preview: serialized.slice(0, 29900) }) : serialized;
}

function parseJson(value) {
  if (!value) return null;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch (error) {
    return null;
  }
}

function positiveId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function positiveIds(values) {
  const source = Array.isArray(values) ? values : [values];
  return Array.from(new Set(source.map(positiveId).filter(Boolean)));
}

function normalizeActivityIds(value) {
  if (value === undefined || value === null || value === "") return [];
  const values = (Array.isArray(value) ? value : [value]).reduce(function (result, item) {
    return result.concat(String(item).split(","));
  }, []).map(function (item) { return item.trim(); });
  if (!values.length) return [];
  if (values.length > 500) throw httpError(400, "Select no more than 500 activity records for a PDF export.");
  const ids = values.map(function (item) {
    const id = positiveId(item);
    if (!id) throw httpError(400, "Invalid activity record selection.");
    return id;
  });
  return Array.from(new Set(ids));
}

function branchScope(requested, ids) {
  if (requested === "global") return "global";
  const uniqueIds = positiveIds(ids || []);
  if (uniqueIds.length > 1 || requested === "multi_branch") return "multi_branch";
  if (uniqueIds.length === 1 || requested === "branch") return "branch";
  return "unknown";
}

function validDate(value) {
  const text = safeString(value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const date = new Date(text + "T00:00:00Z");
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text ? null : text;
}

function escapeLike(value) {
  return String(value || "").replace(/[\\%_]/g, "\\$&");
}

function safeString(value, maxLength) {
  if (value === null || value === undefined) return "";
  const text = String(value).trim();
  return maxLength && text.length > maxLength ? text.slice(0, maxLength) : text;
}

function formatDateTime(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-PH");
}

module.exports = {
  activityModules,
  beginActivityLog,
  completeActivityLog,
  createActivityLogsPdf,
  ensureActivityLogTables,
  listActivityLogs,
  normalizeActivityIds,
  sanitizeActivityData
};
