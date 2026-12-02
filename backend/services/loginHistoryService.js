"use strict";

const PDFDocument = require("pdfkit");
const pool = require("../config/database");
const { queryRows } = require("../utils/databaseTimeout");
const { accessibleStoreIds, hasAllBranchAccess } = require("../utils/storeAccess");
const { httpError } = require("../utils/httpError");

const STAFF_ROLES = new Set(["owner", "manager", "cashier"]);
const LOGIN_EVENTS = new Set([
  "login",
  "logout",
  "branch_switch",
  "session_lock",
  "session_unlock",
  "session_expired",
  "account_switch"
]);
let tableReadyPromise = null;

function ensureLoginHistoryTable() {
  if (!tableReadyPromise) {
    tableReadyPromise = pool.execute(
      `CREATE TABLE IF NOT EXISTS login_history (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT UNSIGNED DEFAULT NULL,
        user_name VARCHAR(150) NOT NULL,
        user_role VARCHAR(50) DEFAULT NULL,
        event_type ENUM('login', 'logout', 'branch_switch', 'session_lock', 'session_unlock', 'session_expired', 'account_switch') NOT NULL,
        status ENUM('success', 'failed') NOT NULL,
        store_id INT UNSIGNED DEFAULT NULL,
        store_name VARCHAR(150) DEFAULT NULL,
        previous_store_id INT UNSIGNED DEFAULT NULL,
        previous_store_name VARCHAR(150) DEFAULT NULL,
        account_identifier VARCHAR(150) DEFAULT NULL,
        ip_address VARCHAR(64) DEFAULT NULL,
        user_agent VARCHAR(255) DEFAULT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_login_history_created (created_at, id),
        INDEX idx_login_history_user_created (user_id, created_at),
        INDEX idx_login_history_store_created (store_id, created_at),
        INDEX idx_login_history_event_status (event_type, status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
    ).then(function () {
      return pool.execute(
        `ALTER TABLE login_history MODIFY COLUMN event_type
         ENUM('login', 'logout', 'branch_switch', 'session_lock', 'session_unlock', 'session_expired', 'account_switch') NOT NULL`
      );
    }).then(function () {
      return true;
    }).catch(function (error) {
      tableReadyPromise = null;
      throw error;
    });
  }
  return tableReadyPromise;
}

async function recordLoginHistoryEvent(input) {
  const entry = input || {};
  const eventType = String(entry.eventType || "").trim().toLowerCase();
  const status = String(entry.status || "success").trim().toLowerCase();
  if (!LOGIN_EVENTS.has(eventType)) throw httpError(400, "Invalid login history event.");
  if (!["success", "failed"].includes(status)) throw httpError(400, "Invalid login history status.");

  const actor = await resolveStaffActor(entry.user, entry.accountIdentifier);
  if (!actor) return null;
  await ensureLoginHistoryTable();
  const storeId = positiveId(entry.storeId);
  const recordedStoreName = safeString(entry.storeName, 150);
  let storeName;
  if (storeId) {
    storeName = recordedStoreName && recordedStoreName !== "All Branch"
      ? recordedStoreName
      : "Branch " + storeId;
  } else {
    storeName = recordedStoreName || (isAllStoreOwner(actor) ? "All Branch" : null);
  }

  const [result] = await pool.execute(
    `INSERT INTO login_history
       (user_id, user_name, user_role, event_type, status, store_id, store_name,
        previous_store_id, previous_store_name, account_identifier, ip_address, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      positiveId(actor.id),
      safeString(actor.fullName || actor.full_name || actor.name || actor.username, 150) || "Unknown account",
      safeString(actor.role, 50) || null,
      eventType,
      status,
      storeId,
      storeName,
      positiveId(entry.previousStoreId),
      safeString(entry.previousStoreName, 150) || null,
      safeString(entry.accountIdentifier, 150) || null,
      safeString(entry.ipAddress, 64) || null,
      safeString(entry.userAgent, 255) || null
    ]
  );
  return Number(result.insertId);
}

async function resolveStaffActor(user, accountIdentifier) {
  if (user && STAFF_ROLES.has(String(user.role || "").toLowerCase())) return user;
  if (user) return null;
  const identifier = safeString(accountIdentifier, 150).trim().toLowerCase();
  if (!identifier) return { fullName: "Unknown account", role: null };
  const [rows] = await pool.execute(
    `SELECT users.id, users.username, users.full_name, roles.name AS role
     FROM users
     JOIN roles ON roles.id = users.role_id
     WHERE LOWER(TRIM(users.username)) = ?
        OR LOWER(TRIM(users.email)) = ?
        OR LOWER(TRIM(users.full_name)) = ?
     ORDER BY users.id ASC
     LIMIT 2`,
    [identifier, identifier, identifier]
  );
  const staffRows = rows.filter(function (row) { return STAFF_ROLES.has(String(row.role || "").toLowerCase()); });
  if (staffRows.length === 1) return staffRows[0];
  if (staffRows.length > 1 || rows.length) return null;
  return { fullName: "Unknown account", role: null };
}

async function listLoginHistory(filters, user) {
  await ensureLoginHistoryTable();
  const options = normalizeFilters(filters || {});
  const allowedStoreIds = accessibleStoreIds(user || {});
  const unrestricted = hasAllBranchAccess(user || {});
  if (options.storeId && !unrestricted && !allowedStoreIds.includes(options.storeId)) {
    throw httpError(403, "You do not have access to the selected branch.");
  }

  const clauses = [];
  const params = [];
  if (options.startDate) {
    clauses.push("lh.created_at >= ?");
    params.push(options.startDate + " 00:00:00");
  }
  if (options.endDate) {
    clauses.push("lh.created_at < DATE_ADD(?, INTERVAL 1 DAY)");
    params.push(options.endDate + " 00:00:00");
  }
  if (options.storeId) {
    clauses.push("(lh.store_id = ? OR (lh.event_type = 'branch_switch' AND lh.previous_store_id = ?))");
    params.push(options.storeId, options.storeId);
  }
  if (options.eventType) {
    clauses.push("lh.event_type = ?");
    params.push(options.eventType);
  }
  if (options.status) {
    clauses.push("lh.status = ?");
    params.push(options.status);
  }
  if (!unrestricted) {
    if (allowedStoreIds.length) {
      const placeholders = allowedStoreIds.map(function () { return "?"; }).join(",");
      clauses.push("(lh.store_id IS NULL OR lh.store_id IN (" + placeholders +
        ") OR lh.previous_store_id IN (" + placeholders + "))");
      params.push.apply(params, allowedStoreIds.concat(allowedStoreIds));
    } else {
      clauses.push("lh.store_id IS NULL");
    }
  }
  if (options.search) {
    const term = "%" + escapeLike(options.search) + "%";
    clauses.push(
      "(lh.user_name LIKE ? ESCAPE '\\\\' OR lh.user_role LIKE ? ESCAPE '\\\\' " +
      "OR lh.event_type LIKE ? ESCAPE '\\\\' OR lh.status LIKE ? ESCAPE '\\\\' " +
      "OR lh.store_name LIKE ? ESCAPE '\\\\' OR lh.previous_store_name LIKE ? ESCAPE '\\\\' " +
      "OR lh.account_identifier LIKE ? ESCAPE '\\\\' OR lh.ip_address LIKE ? ESCAPE '\\\\' " +
      "OR lh.user_agent LIKE ? ESCAPE '\\\\')"
    );
    params.push(term, term, term, term, term, term, term, term, term);
  }
  const whereSql = clauses.length ? " WHERE " + clauses.join(" AND ") : "";
  const [countRow] = await queryRows(
    "SELECT COUNT(*) AS total FROM login_history lh" + whereSql,
    params,
    { label: "Login History count" }
  );
  const total = Number(countRow && countRow.total || 0);
  const totalPages = Math.max(1, Math.ceil(total / options.pageSize));
  const page = Math.min(options.page, totalPages);
  const rows = await queryRows(
    `SELECT lh.id, lh.user_id, lh.user_name, lh.user_role, lh.event_type, lh.status,
            lh.store_id, lh.store_name, lh.previous_store_id, lh.previous_store_name,
            lh.ip_address, lh.user_agent, lh.created_at
     FROM login_history lh${whereSql}
     ORDER BY lh.created_at DESC, lh.id DESC
     LIMIT ? OFFSET ?`,
    params.concat([options.pageSize, (page - 1) * options.pageSize]),
    { label: "Login History records" }
  );
  return {
    records: rows.map(normalizeRow),
    pagination: {
      page,
      pageSize: options.pageSize,
      total,
      totalPages
    }
  };
}

async function createLoginHistoryPdf(filters, user) {
  const firstPage = await listLoginHistory(Object.assign({}, filters || {}, { page: 1, pageSize: 100 }), user);
  if (firstPage.pagination.total > 500) {
    throw httpError(400, "Narrow the filters to export no more than 500 login history records at a time.");
  }
  const records = firstPage.records.slice();
  for (let page = 2; page <= firstPage.pagination.totalPages; page += 1) {
    const result = await listLoginHistory(Object.assign({}, filters || {}, { page, pageSize: 100 }), user);
    records.push.apply(records, result.records);
  }
  const buffer = await renderLoginHistoryPdf(records);
  return {
    buffer,
    filename: "login-history-" + new Date().toISOString().slice(0, 10) + ".pdf"
  };
}

function renderLoginHistoryPdf(records) {
  return new Promise(function (resolve, reject) {
    const doc = new PDFDocument({
      size: "A4",
      layout: "landscape",
      margin: 36,
      bufferPages: true,
      info: { Title: "Login History", Author: "Sakamoto Convenience Store" }
    });
    const chunks = [];
    doc.on("data", function (chunk) { chunks.push(chunk); });
    doc.on("error", reject);
    doc.on("end", function () { resolve(Buffer.concat(chunks)); });
    const columns = [
      ["Date & Time", 105],
      ["User / Role", 130],
      ["Event", 92],
      ["Status", 62],
      ["Branch", 125],
      ["IP / Device", 180]
    ];
    const startX = doc.page.margins.left;
    const tableWidth = columns.reduce(function (sum, column) { return sum + column[1]; }, 0);
    const drawHeader = function () {
      const y = doc.y;
      doc.rect(startX, y, tableWidth, 22).fill("#fff1f3");
      doc.font("Helvetica-Bold").fontSize(8).fillColor("#333333");
      let x = startX;
      columns.forEach(function (column) {
        doc.text(column[0], x + 5, y + 6, { width: column[1] - 10, lineBreak: false });
        x += column[1];
      });
      doc.y = y + 26;
    };
    doc.font("Helvetica-Bold").fontSize(16).fillColor("#111827").text("Login History");
    doc.moveDown(0.3).font("Helvetica").fontSize(8).fillColor("#687280")
      .text("Total exported records: " + records.length);
    doc.moveDown(0.8);
    drawHeader();
    records.forEach(function (record, index) {
      const values = [
        formatDate(record.createdAt),
        [record.userName, record.userRole].filter(Boolean).join(" / "),
        eventLabel(record.eventType),
        record.status,
        branchLabel(record),
        [record.ipAddress, record.userAgent].filter(Boolean).join(" | ") || "—"
      ];
      const y = doc.y;
      if (y + 30 > doc.page.height - doc.page.margins.bottom) {
        doc.addPage({ size: "A4", layout: "landscape", margin: 36 });
        doc.font("Helvetica-Bold").fontSize(8).fillColor("#687280").text("LOGIN HISTORY - CONTINUED");
        doc.moveDown(0.6);
        drawHeader();
      }
      const rowY = doc.y;
      const fill = index % 2 ? "#ffffff" : "#fbfbfc";
      doc.rect(startX, rowY, tableWidth, 30).fill(fill).strokeColor("#e6e9ee").stroke();
      let x = startX;
      columns.forEach(function (column, columnIndex) {
        doc.font("Helvetica").fontSize(7).fillColor("#20242a")
          .text(pdfSafe(values[columnIndex]), x + 5, rowY + 5, {
            width: column[1] - 10,
            height: 24,
            ellipsis: true
          });
        x += column[1];
      });
      doc.y = rowY + 30;
    });
    doc.end();
  });
}

function normalizeFilters(filters) {
  const startDate = validDate(filters.startDate || filters.start_date);
  const endDate = validDate(filters.endDate || filters.end_date);
  if ((filters.startDate || filters.start_date) && !startDate) throw httpError(400, "Invalid login history start date.");
  if ((filters.endDate || filters.end_date) && !endDate) throw httpError(400, "Invalid login history end date.");
  if (startDate && endDate && startDate > endDate) throw httpError(400, "Login history start date must be before end date.");
  const eventType = safeString(filters.eventType || filters.event_type, 30).toLowerCase();
  if (eventType && !LOGIN_EVENTS.has(eventType)) throw httpError(400, "Invalid login history event filter.");
  const status = safeString(filters.status, 10).toLowerCase();
  if (status && !["success", "failed"].includes(status)) throw httpError(400, "Invalid login history status filter.");
  const storeValue = filters.storeId || filters.store_id || "";
  const storeId = storeValue ? positiveId(storeValue) : null;
  if (storeValue && !storeId) throw httpError(400, "Invalid branch filter.");
  return {
    startDate,
    endDate,
    storeId,
    eventType,
    status,
    search: safeString(filters.search, 120).trim(),
    page: Math.max(1, Math.min(100000, Math.trunc(Number(filters.page) || 1))),
    pageSize: Math.max(1, Math.min(100, Math.trunc(Number(filters.pageSize || filters.page_size) || 10)))
  };
}

function normalizeRow(row) {
  return {
    id: Number(row.id),
    userId: row.user_id === null ? null : Number(row.user_id),
    userName: row.user_name || "Unknown account",
    userRole: row.user_role || "",
    eventType: row.event_type,
    status: row.status,
    storeId: row.store_id === null ? null : Number(row.store_id),
    storeName: row.store_name || "",
    previousStoreId: row.previous_store_id === null ? null : Number(row.previous_store_id),
    previousStoreName: row.previous_store_name || "",
    ipAddress: row.ip_address || "",
    userAgent: row.user_agent || "",
    createdAt: row.created_at
  };
}

function eventLabel(eventType) {
  const labels = {
    login: "Login",
    logout: "Logout",
    branch_switch: "Branch Switched",
    session_lock: "Session Locked",
    session_unlock: "Session Unlocked",
    session_expired: "Session Expired",
    account_switch: "Account Switched"
  };
  return labels[eventType] || eventType || "—";
}

function branchLabel(record) {
  if (record.eventType === "branch_switch") {
    return branchContextLabel(record.previousStoreId, record.previousStoreName) +
      " → " + branchContextLabel(record.storeId, record.storeName);
  }
  return branchContextLabel(record.storeId, record.storeName);
}

function branchContextLabel(storeId, storeName) {
  const id = positiveId(storeId);
  if (id) return safeString(storeName, 150) || "Branch " + id;
  return safeString(storeName, 150) || "—";
}

function isAllStoreOwner(user) {
  return String(user && user.role || "").toLowerCase() === "owner" &&
    hasAllBranchAccess(user);
}

function formatDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-US", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit"
  });
}

function pdfSafe(value) {
  return String(value === null || value === undefined ? "" : value)
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7E]/g, "?");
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

function positiveId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function safeString(value, maxLength) {
  if (value === null || value === undefined) return "";
  const text = String(value).trim();
  return maxLength && text.length > maxLength ? text.slice(0, maxLength) : text;
}

module.exports = {
  createLoginHistoryPdf,
  ensureLoginHistoryTable,
  listLoginHistory,
  recordLoginHistoryEvent
};
