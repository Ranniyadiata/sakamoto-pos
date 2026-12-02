const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildReportDateTimeFilter,
  buildReportTransactionFilters
} = require("../backend/services/reportFilterService");

function addDateDays(value, amount) {
  const parts = value.split("-").map(Number);
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + amount));
  return [
    String(date.getUTCFullYear()).padStart(4, "0"),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0")
  ].join("-");
}

test("shared report filters apply overnight periods as one continuous date-time range", function () {
  const filters = buildReportTransactionFilters({
    startDate: "2026-10-05",
    endDate: "2026-10-06",
    startHour: "20",
    endHour: "8"
  }, []);

  assert.deepEqual(filters.filters, [
    "cashier_transactions.created_at BETWEEN ? AND ?"
  ]);
  assert.deepEqual(filters.params, [
    "2026-10-05 20:00:00",
    "2026-10-06 08:00:00"
  ]);
  assert.equal(filters.storeId, 0);
  assert.equal(filters.employeeId, 0);
});

test("multi-day overnight periods can apply the time window to every selected date", function () {
  [
    {
      startDate: "2026-01-11",
      endDate: "2026-02-02",
      startHour: "21",
      endHour: "6"
    },
    {
      startDate: "2026-07-29",
      endDate: "2026-08-03",
      startHour: "18",
      endHour: "9"
    }
  ].forEach(function (range) {
    const filter = buildReportDateTimeFilter({
      startDate: range.startDate,
      endDate: range.endDate,
      startHour: range.startHour,
      endHour: range.endHour
    }, "void_items.created_at", { overnightWithinDateRange: true });

    assert.deepEqual(filter.filters, [
      "DATE(void_items.created_at) >= ?",
      "DATE(void_items.created_at) <= ?",
      "(TIME(void_items.created_at) >= ? OR TIME(void_items.created_at) <= ?)"
    ]);
    assert.deepEqual(filter.params, [
      range.startDate,
      range.endDate,
      String(range.startHour).padStart(2, "0") + ":00:00",
      String(range.endHour).padStart(2, "0") + ":00:00"
    ]);
    const [startHour, endHour] = [Number(range.startHour), Number(range.endHour)];
    function isIncluded(timestamp) {
      const [date, time] = timestamp.split(" ");
      const startTime = String(startHour).padStart(2, "0") + ":00:00";
      const endTime = String(endHour).padStart(2, "0") + ":00:00";
      return date >= range.startDate && date <= range.endDate &&
        (time >= startTime || time <= endTime);
    }
    const nextDate = addDateDays(range.startDate, 1);
    [
      range.startDate + " " + String(startHour).padStart(2, "0") + ":00:00",
      nextDate + " " + String(endHour).padStart(2, "0") + ":00:00",
      range.endDate + " " + String(startHour).padStart(2, "0") + ":00:00",
      range.endDate + " " + String(endHour).padStart(2, "0") + ":00:00"
    ].forEach(function (timestamp) {
      assert.equal(isIncluded(timestamp), true, timestamp + " should be included");
    });
    [
      range.startDate + " 17:17:00",
      nextDate + " 17:00:00",
      range.endDate + " 17:00:00",
      addDateDays(range.endDate, 1) + " " + String(endHour).padStart(2, "0") + ":00:00"
    ].forEach(function (timestamp) {
      assert.equal(isIncluded(timestamp), false, timestamp + " should be excluded");
    });
    assert.equal(isIncluded(nextDate + " " + String(endHour).padStart(2, "0") + ":00:01"), false);
    assert.equal(isIncluded(range.startDate + " " + String(startHour - 1).padStart(2, "0") + ":59:59"), false);
  });
});

test("8 PM to 8 AM overnight filtering includes only those hours on every selected date", function () {
  const range = { startDate: "2026-09-08", endDate: "2026-10-07", startHour: 20, endHour: 8 };
  const filter = buildReportDateTimeFilter({
    startDate: range.startDate,
    endDate: range.endDate,
    startHour: String(range.startHour),
    endHour: String(range.endHour)
  }, "void_items.created_at", { overnightWithinDateRange: true });
  assert.deepEqual(filter.filters, [
    "DATE(void_items.created_at) >= ?",
    "DATE(void_items.created_at) <= ?",
    "(TIME(void_items.created_at) >= ? OR TIME(void_items.created_at) <= ?)"
  ]);
  assert.deepEqual(filter.params, [
    "2026-09-08", "2026-10-07", "20:00:00", "08:00:00"
  ]);

  function isIncluded(timestamp) {
    const [date, time] = timestamp.split(" ");
    return date >= range.startDate && date <= range.endDate &&
      (time >= "20:00:00" || time <= "08:00:00");
  }

  [
    "2026-09-27 20:00:00",
    "2026-09-28 02:00:00",
    "2026-09-28 08:00:00",
    "2026-09-28 20:00:00"
  ].forEach(function (timestamp) {
    assert.equal(isIncluded(timestamp), true, timestamp + " should be included");
  });
  [
    "2026-09-27 17:17:00",
    "2026-09-27 16:28:00",
    "2026-09-27 16:21:00",
    "2026-09-27 16:01:00",
    "2026-09-27 15:53:00",
    "2026-09-28 08:00:01",
    "2026-09-28 17:00:00"
  ].forEach(function (timestamp) {
    assert.equal(isIncluded(timestamp), false, timestamp + " should be excluded");
  });
});

test("single-date overnight periods still continue through the following morning", function () {
  const filter = buildReportDateTimeFilter({
    startDate: "2026-06-12",
    endDate: "2026-06-12",
    startHour: "22",
    endHour: "5"
  }, "void_items.created_at", { overnightWithinDateRange: true });

  assert.deepEqual(filter.filters, ["void_items.created_at BETWEEN ? AND ?"]);
  assert.deepEqual(filter.params, [
    "2026-06-12 22:00:00",
    "2026-06-13 05:00:00"
  ]);
});

test("voided sales overnight filters apply to each date in the selected range", function () {
  const cases = [
    {
      name: "single day",
      range: { startDate: "2026-09-27", endDate: "2026-09-27" },
      startHour: "20",
      endHour: "8",
      timeFilter: "(TIME(pos_void_sale_audit_logs.created_at) >= ? OR TIME(pos_void_sale_audit_logs.created_at) <= ?)",
      included: [
        "2026-09-27 00:00:00",
        "2026-09-27 08:00:00",
        "2026-09-27 20:00:00",
        "2026-09-27 23:59:59"
      ],
      excluded: [
        "2026-09-26 20:00:00",
        "2026-09-27 08:00:01",
        "2026-09-27 19:59:59",
        "2026-09-28 00:00:00"
      ]
    },
    {
      name: "multiple days",
      range: { startDate: "2026-09-01", endDate: "2026-09-30" },
      startHour: "20",
      endHour: "8",
      timeFilter: "(TIME(pos_void_sale_audit_logs.created_at) >= ? OR TIME(pos_void_sale_audit_logs.created_at) <= ?)",
      included: [
        "2026-09-01 00:00:00",
        "2026-09-15 08:00:00",
        "2026-09-27 20:00:00",
        "2026-09-30 23:59:59"
      ],
      excluded: [
        "2026-08-31 20:00:00",
        "2026-09-15 08:00:01",
        "2026-09-27 17:17:00",
        "2026-09-27 16:28:00",
        "2026-09-27 16:21:00",
        "2026-09-27 16:01:00",
        "2026-09-27 15:53:00",
        "2026-09-27 19:59:59",
        "2026-10-01 00:00:00"
      ]
    },
    {
      name: "multiple days normal daytime",
      range: { startDate: "2026-09-01", endDate: "2026-09-30" },
      startHour: "8",
      endHour: "17",
      timeFilter: "TIME(pos_void_sale_audit_logs.created_at) BETWEEN ? AND ?",
      included: [
        "2026-09-01 08:00:00",
        "2026-09-15 12:00:00",
        "2026-09-30 17:00:00"
      ],
      excluded: [
        "2026-08-31 12:00:00",
        "2026-09-15 07:59:59",
        "2026-09-15 17:00:01",
        "2026-10-01 12:00:00"
      ]
    }
  ];

  cases.forEach(function (testCase) {
    const filter = buildReportDateTimeFilter({
      startDate: testCase.range.startDate,
      endDate: testCase.range.endDate,
      startHour: testCase.startHour,
      endHour: testCase.endHour
    }, "pos_void_sale_audit_logs.created_at", { overnightPerDate: true });

    assert.deepEqual(filter.filters, [
      "DATE(pos_void_sale_audit_logs.created_at) >= ?",
      "DATE(pos_void_sale_audit_logs.created_at) <= ?",
      testCase.timeFilter
    ], testCase.name + " filter");
    assert.deepEqual(filter.params, [
      testCase.range.startDate,
      testCase.range.endDate,
      String(testCase.startHour).padStart(2, "0") + ":00:00",
      String(testCase.endHour).padStart(2, "0") + ":00:00"
    ], testCase.name + " parameters");

    function matchesSelectedFilter(timestamp) {
      const parts = timestamp.split(" ");
      return parts[0] >= testCase.range.startDate &&
        parts[0] <= testCase.range.endDate &&
        (Number(testCase.startHour) > Number(testCase.endHour)
          ? parts[1] >= String(testCase.startHour).padStart(2, "0") + ":00:00" ||
            parts[1] <= String(testCase.endHour).padStart(2, "0") + ":00:00"
          : parts[1] >= String(testCase.startHour).padStart(2, "0") + ":00:00" &&
            parts[1] <= String(testCase.endHour).padStart(2, "0") + ":00:00");
    }

    testCase.included.forEach(function (timestamp) {
      assert.equal(matchesSelectedFilter(timestamp), true, timestamp + " should be included for " + testCase.name);
    });
    testCase.excluded.forEach(function (timestamp) {
      assert.equal(matchesSelectedFilter(timestamp), false, timestamp + " should be excluded for " + testCase.name);
    });
  });
});

test("shared report filters retain access scope and selected store and cashier", function () {
  const filters = buildReportTransactionFilters({
    startDate: "2026-10-05",
    endDate: "2026-10-06",
    startHour: "20",
    endHour: "8",
    storeId: "3",
    employeeId: "17"
  }, [2, 3]);

  assert.deepEqual(filters.filters, [
    "cashier_transactions.store_id IN (?,?)",
    "cashier_transactions.store_id = ?",
    "cashier_transactions.cashier_id = ?",
    "cashier_transactions.created_at BETWEEN ? AND ?"
  ]);
  assert.deepEqual(filters.params, [
    2, 3, 3, 17, "2026-10-05 20:00:00", "2026-10-06 08:00:00"
  ]);
  assert.equal(filters.invalidStore, false);
});

test("shared report filters include all authorized branches and isolate a newly added branch", function () {
  const authorizedIds = [2, 3, 987654];
  const allStores = buildReportTransactionFilters({
    startDate: "2026-10-05",
    endDate: "2026-10-06"
  }, authorizedIds);
  assert.deepEqual(allStores.filters, [
    "cashier_transactions.store_id IN (?,?,?)",
    "DATE(cashier_transactions.created_at) >= ?",
    "DATE(cashier_transactions.created_at) <= ?"
  ]);
  assert.deepEqual(allStores.params, [2, 3, 987654, "2026-10-05", "2026-10-06"]);

  const newBranchOnly = buildReportTransactionFilters({
    startDate: "2026-10-05",
    endDate: "2026-10-06",
    storeId: "987654"
  }, authorizedIds);
  assert.deepEqual(newBranchOnly.filters, [
    "cashier_transactions.store_id IN (?,?,?)",
    "cashier_transactions.store_id = ?",
    "DATE(cashier_transactions.created_at) >= ?",
    "DATE(cashier_transactions.created_at) <= ?"
  ]);
  assert.deepEqual(newBranchOnly.params, [2, 3, 987654, 987654, "2026-10-05", "2026-10-06"]);
  assert.equal(newBranchOnly.invalidStore, false);
});

test("shared report filters preserve all-day and daytime multi-day behavior", function () {
  assert.deepEqual(buildReportDateTimeFilter({
    startDate: "2026-10-05",
    endDate: "2026-10-06"
  }), {
    filters: [
      "DATE(cashier_transactions.created_at) >= ?",
      "DATE(cashier_transactions.created_at) <= ?"
    ],
    params: ["2026-10-05", "2026-10-06"],
    startDate: "2026-10-05",
    endDate: "2026-10-06",
    startHour: null,
    endHour: null
  });

  test("index-friendly date filters preserve inclusive calendar dates with half-open timestamp bounds", function () {
    const filters = buildReportTransactionFilters({
      startDate: "2026-10-05",
      endDate: "2026-10-06",
      startHour: "8",
      endHour: "17"
    }, [3], {
      indexFriendlyDateRange: true
    });

    assert.deepEqual(filters.filters, [
      "cashier_transactions.store_id IN (?)",
      "cashier_transactions.created_at >= ?",
      "cashier_transactions.created_at < ?",
      "TIME(cashier_transactions.created_at) BETWEEN ? AND ?"
    ]);
    assert.deepEqual(filters.params, [
      3,
      "2026-10-05 00:00:00",
      "2026-10-07 00:00:00",
      "08:00:00",
      "17:00:00"
    ]);
  });

  assert.deepEqual(buildReportDateTimeFilter({
    startDate: "2026-10-05",
    endDate: "2026-10-06",
    startHour: "8",
    endHour: "17"
  }).filters, [
    "DATE(cashier_transactions.created_at) >= ?",
    "DATE(cashier_transactions.created_at) <= ?",
    "TIME(cashier_transactions.created_at) BETWEEN ? AND ?"
  ]);
  assert.deepEqual(buildReportDateTimeFilter({
    startDate: "2026-10-05",
    endDate: "2026-10-06",
    startHour: "8",
    endHour: "17"
  }).params, ["2026-10-05", "2026-10-06", "08:00:00", "17:00:00"]);
});

test("multi-day midnight-through-11-PM custom period applies exact inclusive date and time bounds", function () {
  const filter = buildReportDateTimeFilter({
    startDate: "2026-10-01",
    endDate: "2026-10-07",
    startHour: "0",
    endHour: "23"
  });

  assert.deepEqual(filter.filters, [
    "DATE(cashier_transactions.created_at) >= ?",
    "DATE(cashier_transactions.created_at) <= ?",
    "TIME(cashier_transactions.created_at) BETWEEN ? AND ?"
  ]);
  assert.deepEqual(filter.params, [
    "2026-10-01",
    "2026-10-07",
    "00:00:00",
    "23:00:00"
  ]);

  function isIncluded(value) {
    const parts = value.split(" ");
    return parts[0] >= filter.params[0] && parts[0] <= filter.params[1] &&
      parts[1] >= filter.params[2] && parts[1] <= filter.params[3];
  }

  [
    "2026-10-01 00:00:00",
    "2026-10-01 23:00:00",
    "2026-10-04 12:30:00",
    "2026-10-07 00:00:00",
    "2026-10-07 23:00:00"
  ].forEach(function (datetime) {
    assert.equal(isIncluded(datetime), true, datetime + " should be included");
  });
  [
    "2026-09-30 23:00:00",
    "2026-10-01 23:00:01",
    "2026-10-07 23:00:01",
    "2026-10-08 00:00:00"
  ].forEach(function (datetime) {
    assert.equal(isIncluded(datetime), false, datetime + " should be excluded");
  });
});

test("shared report filters preserve single-day overnight and timestamp aliases", function () {
  const singleDay = buildReportDateTimeFilter({
    startDate: "2026-10-05",
    endDate: "2026-10-05",
    startHour: "20",
    endHour: "8"
  });
  assert.deepEqual(singleDay.filters, [
    "cashier_transactions.created_at BETWEEN ? AND ?"
  ]);
  assert.deepEqual(singleDay.params, [
    "2026-10-05 20:00:00", "2026-10-06 08:00:00"
  ]);

  assert.deepEqual(buildReportDateTimeFilter({
    date_from: "2026-10-05",
    date_to: "2026-10-06",
    start_hour: "20",
    end_hour: "8"
  }, "report_rows.created_at").filters, [
    "report_rows.created_at BETWEEN ? AND ?"
  ]);

  const overnightRange = buildReportDateTimeFilter({
    startDate: "2026-09-07",
    endDate: "2026-10-06",
    startHour: "20",
    endHour: "8"
  }, "claims.claimed_at");
  assert.deepEqual(overnightRange.filters, ["claims.claimed_at BETWEEN ? AND ?"]);
  assert.deepEqual(overnightRange.params, [
    "2026-09-07 20:00:00",
    "2026-10-06 08:00:00"
  ]);
  function isWithinOvernightPeriod(value) {
    return value >= overnightRange.params[0] && value <= overnightRange.params[1];
  }
  [
    "2026-09-07 20:00:00",
    "2026-09-07 23:59:59",
    "2026-09-08 00:00:00",
    "2026-10-06 08:00:00"
  ].forEach(function (datetime) {
    assert.equal(isWithinOvernightPeriod(datetime), true, datetime + " should be included");
  });
  [
    "2026-09-07 19:59:59",
    "2026-10-06 08:00:01",
    "2026-10-06 20:00:00"
  ].forEach(function (datetime) {
    assert.equal(isWithinOvernightPeriod(datetime), false, datetime + " should be excluded");
  });
});

test("receipt date and time filters match shared SQL and parameters for the requested ranges", function () {
  const cases = [
    {
      name: "Oct 1–Oct 1 All Day",
      query: { startDate: "2026-10-01", endDate: "2026-10-01" },
      filters: [
        "DATE(cashier_transactions.created_at) >= ?",
        "DATE(cashier_transactions.created_at) <= ?"
      ],
      params: ["2026-10-01", "2026-10-01"]
    },
    {
      name: "Oct 3–Oct 7 All Day",
      query: { startDate: "2026-10-03", endDate: "2026-10-07" },
      filters: [
        "DATE(cashier_transactions.created_at) >= ?",
        "DATE(cashier_transactions.created_at) <= ?"
      ],
      params: ["2026-10-03", "2026-10-07"]
    },
    {
      name: "Oct 1–Oct 1 daytime",
      query: { startDate: "2026-10-01", endDate: "2026-10-01", startHour: "2", endHour: "8" },
      filters: [
        "DATE(cashier_transactions.created_at) >= ?",
        "DATE(cashier_transactions.created_at) <= ?",
        "TIME(cashier_transactions.created_at) BETWEEN ? AND ?"
      ],
      params: ["2026-10-01", "2026-10-01", "02:00:00", "08:00:00"]
    },
    {
      name: "Oct 3–Oct 7 daytime",
      query: { startDate: "2026-10-03", endDate: "2026-10-07", startHour: "2", endHour: "8" },
      filters: [
        "DATE(cashier_transactions.created_at) >= ?",
        "DATE(cashier_transactions.created_at) <= ?",
        "TIME(cashier_transactions.created_at) BETWEEN ? AND ?"
      ],
      params: ["2026-10-03", "2026-10-07", "02:00:00", "08:00:00"]
    },
    {
      name: "Oct 1–Oct 1 overnight",
      query: { startDate: "2026-10-01", endDate: "2026-10-01", startHour: "20", endHour: "8" },
      filters: ["cashier_transactions.created_at BETWEEN ? AND ?"],
      params: ["2026-10-01 20:00:00", "2026-10-02 08:00:00"]
    },
    {
      name: "Oct 3–Oct 7 overnight",
      query: { startDate: "2026-10-03", endDate: "2026-10-07", startHour: "20", endHour: "8" },
      filters: ["cashier_transactions.created_at BETWEEN ? AND ?"],
      params: ["2026-10-03 20:00:00", "2026-10-07 08:00:00"]
    }
  ];

  cases.forEach(function (testCase) {
    const result = buildReportDateTimeFilter(testCase.query);
    assert.deepEqual(result.filters, testCase.filters, testCase.name + " SQL");
    assert.deepEqual(result.params, testCase.params, testCase.name + " parameters");
  });
});
