const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const context = {
  window: {},
  document: {}
};
vm.runInNewContext(
  fs.readFileSync(path.join(__dirname, "..", "assets", "js", "report-date-range-picker.js"), "utf8"),
  context
);

function pageWithValues(values) {
  return {
    querySelector: function (selector) {
      return Object.prototype.hasOwnProperty.call(values, selector)
        ? { value: values[selector] }
        : null;
    }
  };
}

test("shared report filter state serializes common page controls and custom hours", function () {
  const state = context.window.SakamotoReportFilters.fromPage(pageWithValues({
    "[data-start-date]": "2026-10-05",
    "[data-end-date]": "2026-10-06",
    "[data-store-filter]": "",
    "[data-employee-filter]": "",
    "[data-time-filter]": "custom",
    "[data-start-hour]": "20",
    "[data-end-hour]": "8"
  }));

  assert.deepEqual(JSON.parse(JSON.stringify(state)), {
    startDate: "2026-10-05",
    endDate: "2026-10-06",
    storeId: "",
    employeeId: "",
    startHour: "20",
    endHour: "8"
  });
});

test("shared report filter state omits custom hours for All Day and absent controls", function () {
  const state = context.window.SakamotoReportFilters.fromPage(pageWithValues({
    "[data-start-date]": "2026-10-05",
    "[data-end-date]": "2026-10-06",
    "[data-time-filter]": "allDay",
    "[data-start-hour]": "20",
    "[data-end-hour]": "8"
  }));

  assert.deepEqual(JSON.parse(JSON.stringify(state)), {
    startDate: "2026-10-05",
    endDate: "2026-10-06",
    storeId: "",
    employeeId: "",
    startHour: "",
    endHour: ""
  });
});

test("Taxes picker filter state preserves selected dates across month and year boundaries", function () {
  const selectedRanges = [
    ["2026-10-06", "2026-10-07"],
    ["2026-12-31", "2027-01-01"]
  ];

  selectedRanges.forEach(function (range) {
    const state = context.window.SakamotoReportFilters.fromPage(pageWithValues({
      "[data-start-date]": range[0],
      "[data-end-date]": range[1],
      "[data-time-filter]": "allDay"
    }));

    assert.equal(state.startDate, range[0]);
    assert.equal(state.endDate, range[1]);
  });
});
