(function (root, factory) {
  const api = factory();
  if (root) root.SakamotoReportTimeSeries = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  const DAY_MS = 24 * 60 * 60 * 1000;

  function chooseGranularity(startDate, endDate) {
    const days = inclusiveDayCount(startDate, endDate);
    if (days <= 31) return "day";
    if (days <= 180) return "week";
    if (days <= 730) return "month";
    return "year";
  }

  function buildContinuousSeries(rows, options) {
    const settings = options || {};
    const startDate = normalizeDate(settings.startDate);
    const endDate = normalizeDate(settings.endDate);
    const dateKey = settings.dateKey || "date";
    const metrics = settings.metrics || [];
    const granularity = settings.granularity || chooseGranularity(startDate, endDate);
    if (!startDate || !endDate || startDate > endDate) return { granularity, buckets: [] };

    const bucketDefinitions = buildBucketDefinitions(startDate, endDate, granularity);
    const bucketsByKey = new Map();
    const buckets = bucketDefinitions.map(function (definition) {
      const bucket = {
        key: definition.key,
        startDate: definition.startDate,
        endDate: definition.endDate,
        label: axisLabel(definition, granularity, spansMultipleYears(startDate, endDate)),
        tooltipLabel: tooltipLabel(definition)
      };
      metrics.forEach(function (metric) { bucket[metric] = 0; });
      bucketsByKey.set(definition.key, bucket);
      return bucket;
    });

    (rows || []).forEach(function (row) {
      const rowDate = normalizeDate(row && row[dateKey]);
      if (!rowDate || rowDate < startDate || rowDate > endDate) return;
      const bucket = bucketsByKey.get(bucketKey(rowDate, granularity));
      if (!bucket) return;
      metrics.forEach(function (metric) {
        bucket[metric] += finiteNumber(row[metric]);
      });
    });

    return { granularity, buckets };
  }

  function buildBucketDefinitions(startDate, endDate, granularity) {
    const buckets = [];
    const selectedStart = parseDate(startDate);
    const selectedEnd = parseDate(endDate);
    let cursor = bucketAnchor(selectedStart, granularity);
    while (cursor <= selectedEnd) {
      const naturalEnd = bucketNaturalEnd(cursor, granularity);
      const visibleStart = cursor < selectedStart ? selectedStart : cursor;
      const visibleEnd = naturalEnd > selectedEnd ? selectedEnd : naturalEnd;
      buckets.push({
        key: bucketKey(cursor, granularity),
        startDate: toIsoDate(visibleStart),
        endDate: toIsoDate(visibleEnd)
      });
      cursor = nextBucket(cursor, granularity);
    }
    return buckets;
  }

  function inclusiveDayCount(startDate, endDate) {
    const start = parseDate(startDate);
    const end = parseDate(endDate);
    if (!start || !end || start > end) return 0;
    return Math.floor((end - start) / DAY_MS) + 1;
  }

  function bucketAnchor(value, granularity) {
    const date = parseDate(value);
    if (granularity === "week") {
      const day = date.getUTCDay();
      date.setUTCDate(date.getUTCDate() + (day === 0 ? -6 : 1 - day));
    } else if (granularity === "month") {
      date.setUTCDate(1);
    } else if (granularity === "year") {
      date.setUTCMonth(0, 1);
    }
    return date;
  }

  function bucketNaturalEnd(anchor, granularity) {
    if (granularity === "day") return new Date(anchor);
    const next = nextBucket(anchor, granularity);
    next.setUTCDate(next.getUTCDate() - 1);
    return next;
  }

  function nextBucket(anchor, granularity) {
    const next = new Date(anchor);
    if (granularity === "day") next.setUTCDate(next.getUTCDate() + 1);
    if (granularity === "week") next.setUTCDate(next.getUTCDate() + 7);
    if (granularity === "month") next.setUTCMonth(next.getUTCMonth() + 1, 1);
    if (granularity === "year") next.setUTCFullYear(next.getUTCFullYear() + 1, 0, 1);
    return next;
  }

  function bucketKey(value, granularity) {
    return toIsoDate(bucketAnchor(value, granularity));
  }

  function axisLabel(definition, granularity, includeYear) {
    const start = parseDate(definition.startDate);
    const end = parseDate(definition.endDate);
    if (granularity === "year") return String(start.getUTCFullYear());
    if (granularity === "month") return formatDate(start, { month: "short", year: "numeric" });
    if (granularity === "day") {
      return formatDate(start, includeYear
        ? { month: "short", day: "numeric", year: "numeric" }
        : { month: "short", day: "numeric" });
    }
    return compactRangeLabel(start, end, includeYear);
  }

  function compactRangeLabel(start, end, includeYear) {
    const sameMonth = start.getUTCFullYear() === end.getUTCFullYear() && start.getUTCMonth() === end.getUTCMonth();
    const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
    if (sameMonth) {
      const prefix = formatDate(start, { month: "short", day: "numeric" });
      const suffix = String(end.getUTCDate());
      return includeYear ? prefix + "-" + suffix + ", " + start.getUTCFullYear() : prefix + "-" + suffix;
    }
    if (sameYear) {
      const label = formatDate(start, { month: "short", day: "numeric" }) + "-" + formatDate(end, { month: "short", day: "numeric" });
      return includeYear ? label + ", " + start.getUTCFullYear() : label;
    }
    return formatDate(start, { month: "short", day: "numeric", year: "numeric" }) + "-" +
      formatDate(end, { month: "short", day: "numeric", year: "numeric" });
  }

  function tooltipLabel(definition) {
    const start = parseDate(definition.startDate);
    const end = parseDate(definition.endDate);
    const startLabel = formatDate(start, { month: "short", day: "numeric", year: "numeric" });
    if (definition.startDate === definition.endDate) return startLabel;
    return startLabel + " - " + formatDate(end, { month: "short", day: "numeric", year: "numeric" });
  }

  function spansMultipleYears(startDate, endDate) {
    const start = parseDate(startDate);
    const end = parseDate(endDate);
    return Boolean(start && end && start.getUTCFullYear() !== end.getUTCFullYear());
  }

  function intervalLabel(granularity) {
    return { day: "Daily", week: "Weekly", month: "Monthly", year: "Yearly" }[granularity] || "Automatic";
  }

  function normalizeDate(value) {
    const date = parseDate(value);
    return date ? toIsoDate(date) : "";
  }

  function parseDate(value) {
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? null : new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
    }
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ""));
    if (!match) return null;
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function toIsoDate(date) {
    return date.toISOString().slice(0, 10);
  }

  function formatDate(date, options) {
    return date.toLocaleDateString("en-US", Object.assign({ timeZone: "UTC" }, options));
  }

  function finiteNumber(value) {
    const number = Number(value || 0);
    return Number.isFinite(number) ? number : 0;
  }

  return {
    buildContinuousSeries,
    chooseGranularity,
    inclusiveDayCount,
    intervalLabel
  };
});
