function buildReportTransactionFilters(query, accessIds, options) {
  const settings = options || {};
  const transactionAlias = settings.transactionAlias || "cashier_transactions";
  const storeExpression = settings.storeExpression || transactionAlias + ".store_id";
  const cashierExpression = settings.cashierExpression || transactionAlias + ".cashier_id";
  const employeeFilter = settings.employeeFilter;
  const timestampExpression = settings.timestampExpression || transactionAlias + ".created_at";
  const storeIds = Array.isArray(accessIds) ? accessIds : [];
  const filters = [];
  const params = [];
  const storeId = positiveId(query && (query.storeId || query.store_id));
  const employeeId = positiveId(query && (query.employeeId || query.employee_id));
  const invalidStore = Boolean(storeId && storeIds.length && !storeIds.includes(storeId));

  if (storeIds.length) {
    filters.push(storeExpression + " IN (" + storeIds.map(() => "?").join(",") + ")");
    params.push(...storeIds);
  }
  if (storeId) {
    filters.push(storeExpression + " = ?");
    params.push(storeId);
  }
  if (employeeId) {
    if (typeof employeeFilter === "function") {
      const condition = employeeFilter(employeeId);
      filters.push(condition.sql);
      params.push(...condition.params);
    } else {
      filters.push(cashierExpression + " = ?");
      params.push(employeeId);
    }
  }

  const dateTimeFilter = buildReportDateTimeFilter(query, timestampExpression, settings);
  filters.push(...dateTimeFilter.filters);
  params.push(...dateTimeFilter.params);

  return {
    filters,
    params,
    storeId,
    employeeId,
    invalidStore,
    startDate: dateTimeFilter.startDate,
    endDate: dateTimeFilter.endDate,
    startHour: dateTimeFilter.startHour,
    endHour: dateTimeFilter.endHour
  };
}

function buildReportDateTimeFilter(query, timestampExpression, options) {
  const source = query || {};
  const settings = options || {};
  const timestamp = timestampExpression || "cashier_transactions.created_at";
  const filters = [];
  const params = [];
  const startDate = clean(source.startDate || source.start_date || source.dateFrom || source.date_from);
  const endDate = clean(source.endDate || source.end_date || source.dateTo || source.date_to);
  const startHour = validHour(source.startHour !== undefined ? source.startHour : source.start_hour);
  const endHour = validHour(source.endHour !== undefined ? source.endHour : source.end_hour);
  const hasCustomPeriod = startHour !== null && endHour !== null;
  const isOvernightPeriod = hasCustomPeriod && startHour > endHour;

  if (startDate && endDate && isOvernightPeriod && settings.overnightPerDate) {
    filters.push("DATE(" + timestamp + ") >= ?");
    params.push(startDate);
    filters.push("DATE(" + timestamp + ") <= ?");
    params.push(endDate);
    filters.push("(TIME(" + timestamp + ") >= ? OR TIME(" + timestamp + ") <= ?)");
    params.push(formatHour(startHour), formatHour(endHour));
  } else if (startDate && endDate && isOvernightPeriod && startDate !== endDate && settings.overnightWithinDateRange) {
    filters.push("DATE(" + timestamp + ") >= ?");
    params.push(startDate);
    filters.push("DATE(" + timestamp + ") <= ?");
    params.push(endDate);
    filters.push("(TIME(" + timestamp + ") >= ? OR TIME(" + timestamp + ") <= ?)");
    params.push(formatHour(startHour), formatHour(endHour));
  } else if (startDate && endDate && isOvernightPeriod) {
    const finalDate = startDate === endDate ? addDateDays(endDate, 1) : endDate;
    filters.push(timestamp + " BETWEEN ? AND ?");
    params.push(
      formatDateTime(startDate, startHour),
      formatDateTime(finalDate, endHour)
    );
  } else {
    if (startDate) {
      if (settings.indexFriendlyDateRange && isValidDateOnly(startDate)) {
        filters.push(timestamp + " >= ?");
        params.push(formatDateTime(startDate, 0));
      } else {
        filters.push("DATE(" + timestamp + ") >= ?");
        params.push(startDate);
      }
    }
    if (endDate) {
      if (settings.indexFriendlyDateRange && isValidDateOnly(endDate)) {
        filters.push(timestamp + " < ?");
        params.push(formatDateTime(addDateDays(endDate, 1), 0));
      } else {
        filters.push("DATE(" + timestamp + ") <= ?");
        params.push(endDate);
      }
    }
    if (hasCustomPeriod) {
      const startTime = formatHour(startHour);
      const endTime = formatHour(endHour);
      if (isOvernightPeriod) {
        filters.push("(TIME(" + timestamp + ") >= ? OR TIME(" + timestamp + ") <= ?)");
      } else {
        filters.push("TIME(" + timestamp + ") BETWEEN ? AND ?");
      }
      params.push(startTime, endTime);
    }
  }

  return { filters, params, startDate, endDate, startHour, endHour };
}

function validHour(value) {
  if (value === undefined || value === null || value === "") return null;
  const hour = Number(value);
  return Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : null;
}

function isValidDateOnly(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parts = value.split("-").map(Number);
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return date.getUTCFullYear() === parts[0] &&
    date.getUTCMonth() === parts[1] - 1 &&
    date.getUTCDate() === parts[2];
}

function positiveId(value) {
  const id = Number(value || 0);
  return Number.isInteger(id) && id > 0 ? id : 0;
}

function clean(value) {
  return String(value || "").trim();
}

function formatHour(hour) {
  return String(hour).padStart(2, "0") + ":00:00";
}

function formatDateTime(date, hour) {
  return date + " " + formatHour(hour);
}

function addDateDays(value, amount) {
  const parts = value.split("-").map(Number);
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + amount));
  return [
    String(date.getUTCFullYear()).padStart(4, "0"),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0")
  ].join("-");
}

module.exports = {
  buildReportDateTimeFilter,
  buildReportTransactionFilters
};
