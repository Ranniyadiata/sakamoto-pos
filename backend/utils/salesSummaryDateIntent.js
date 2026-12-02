function resolveSalesSummaryDateIntent(question, options) {
  const settings = options || {};
  const timeZone = settings.timeZone || "Asia/Manila";
  const today = getDateParts(settings.now || new Date(), timeZone);
  const text = String(question || "").toLowerCase().replace(/'s\b/g, "");
  let range;

  if (/\b(?:last|previous|prior) year\b/.test(text)) {
    range = [
      { year: today.year - 1, month: 1, day: 1 },
      { year: today.year - 1, month: 12, day: 31 }
    ];
  } else if (/\b(?:this|current) year\b/.test(text)) {
    range = [{ year: today.year, month: 1, day: 1 }, today];
  } else if (/\b(?:last|previous|prior) quarter\b/.test(text)) {
    const currentQuarterMonth = Math.floor((today.month - 1) / 3) * 3 + 1;
    const currentQuarterStart = { year: today.year, month: currentQuarterMonth, day: 1 };
    const lastQuarterStart = addMonths(currentQuarterStart, -3);
    range = [lastQuarterStart, addDays(currentQuarterStart, -1)];
  } else if (/\b(?:this|current) quarter\b/.test(text)) {
    const quarterStartMonth = Math.floor((today.month - 1) / 3) * 3 + 1;
    range = [{ year: today.year, month: quarterStartMonth, day: 1 }, today];
  } else if (/\b(?:last|previous|prior) month\b/.test(text)) {
    const thisMonth = { year: today.year, month: today.month, day: 1 };
    range = [addMonths(thisMonth, -1), addDays(thisMonth, -1)];
  } else if (/\b(?:this|current) month\b/.test(text)) {
    range = [{ year: today.year, month: today.month, day: 1 }, today];
  } else if (/\b(?:last|previous|prior) week\b/.test(text)) {
    const weekStart = addDays(today, -((getWeekday(today) + 6) % 7));
    const lastWeekStart = addDays(weekStart, -7);
    range = [lastWeekStart, addDays(lastWeekStart, 6)];
  } else if (/\b(?:this|current) week\b/.test(text)) {
    range = [addDays(today, -((getWeekday(today) + 6) % 7)), today];
  } else if (/\byesterday\b/.test(text)) {
    const yesterday = addDays(today, -1);
    range = [yesterday, yesterday];
  } else if (/\btoday\b/.test(text)) {
    range = [today, today];
  } else {
    range = resolveExplicitDateRange(text, today);
  }

  if (!range) {
    const rolling = text.match(/\b(?:last|past|previous)\s+(\d{1,3})\s+(days?|weeks?|months?)\b/);
    if (rolling) {
      const count = Number(rolling[1]);
      if (count > 0 && /^days?/.test(rolling[2])) {
        range = [addDays(today, 1 - count), today];
      } else if (count > 0 && /^weeks?/.test(rolling[2])) {
        range = [addDays(today, 1 - count * 7), today];
      } else if (count > 0) {
        range = [addMonthsClamped(today, -count), today];
      }
    }
  }
  return range ? { startDate: formatDate(range[0]), endDate: formatDate(range[1]) } : null;
}

function resolveExplicitDateRange(text, today) {
  const isoRange = text.match(/\b(?:from|between)\s+(\d{4}-\d{2}-\d{2})\s+(?:to|and|through|until)\s+(\d{4}-\d{2}-\d{2})\b/);
  if (isoRange) {
    const start = parseDate(isoRange[1]);
    const end = parseDate(isoRange[2]);
    return start && end && compareDates(start, end) <= 0 ? [start, end] : null;
  }

  const namedRange = text.match(new RegExp(
    "\\b(?:from|between)\\s+(" + MONTH_PATTERN + ")\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?\\s+" +
    "(?:to|and|through|until)\\s+(" + MONTH_PATTERN + ")\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?\\b"
  ));
  if (namedRange) {
    const startMonth = monthNumber(namedRange[1]);
    const endMonth = monthNumber(namedRange[4]);
    const startYear = Number(namedRange[3] || inferYear(startMonth, today));
    const endYear = Number(namedRange[6] || (namedRange[3]
      ? startYear + (endMonth < startMonth ? 1 : 0)
      : inferYear(endMonth, today) + (endMonth < startMonth ? 1 : 0)));
    const start = { year: startYear, month: startMonth, day: Number(namedRange[2]) };
    const end = { year: endYear, month: endMonth, day: Number(namedRange[5]) };
    return isValidDate(start) && isValidDate(end) && compareDates(start, end) <= 0
      ? [start, end]
      : null;
  }

  const monthYear = text.match(new RegExp("\\b(" + MONTH_PATTERN + ")\\s+(\\d{4})\\b"));
  if (monthYear) {
    const month = monthNumber(monthYear[1]);
    return month ? monthRange(Number(monthYear[2]), month) : null;
  }

  const namedDate = text.match(new RegExp("\\b(" + MONTH_PATTERN + ")\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?\\b"));
  if (namedDate) {
    const month = monthNumber(namedDate[1]);
    const year = Number(namedDate[3] || inferYear(month, today));
    const date = { year, month, day: Number(namedDate[2]) };
    return isValidDate(date) ? [date, date] : null;
  }

  const isoDate = text.match(/\b(?:on|for|dated?)?\s*(\d{4}-\d{2}-\d{2})\b/);
  if (isoDate) {
    const date = parseDate(isoDate[1]);
    return date ? [date, date] : null;
  }

  const monthOnly = text.match(new RegExp("\\b(?:in|during|for)\\s+(" + MONTH_PATTERN + ")\\b"));
  if (monthOnly) {
    const month = monthNumber(monthOnly[1]);
    const year = inferYear(month, today);
    return month ? monthRange(year, month) : null;
  }

  const yearOnly = text.match(/\b(?:in|during|for)\s+((?:19|20)\d{2})\b/);
  if (yearOnly) {
    const year = Number(yearOnly[1]);
    return [{ year, month: 1, day: 1 }, { year, month: 12, day: 31 }];
  }
  return null;
}

function inferYear(month, today) {
  return month > today.month ? today.year - 1 : today.year;
}

const MONTH_NAMES = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december"
];
const MONTH_PATTERN = "(?:january|jan\\.?|february|feb\\.?|march|mar\\.?|april|apr\\.?|may|june|jun\\.?|july|jul\\.?|august|aug\\.?|september|sept?\\.?|october|oct\\.?|november|nov\\.?|december|dec\\.?)";

function monthNumber(value) {
  const normalized = String(value).toLowerCase().replace(/\./g, "");
  const fullName = MONTH_NAMES.find(function (name) {
    return name === normalized || name.slice(0, 3) === normalized;
  });
  return fullName ? MONTH_NAMES.indexOf(fullName) + 1 : 0;
}

function monthRange(year, month) {
  const start = { year, month, day: 1 };
  return [start, { year, month, day: daysInMonth(year, month) }];
}

function getDateParts(value, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(value);
  const result = {};
  parts.forEach(function (part) {
    if (part.type !== "literal") result[part.type] = Number(part.value);
  });
  return { year: result.year, month: result.month, day: result.day };
}

function getWeekday(date) {
  return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
}

function addDays(date, amount) {
  const value = new Date(Date.UTC(date.year, date.month - 1, date.day + amount));
  return { year: value.getUTCFullYear(), month: value.getUTCMonth() + 1, day: value.getUTCDate() };
}

function addMonths(date, amount) {
  const value = new Date(Date.UTC(date.year, date.month - 1 + amount, 1));
  return { year: value.getUTCFullYear(), month: value.getUTCMonth() + 1, day: date.day };
}

function addMonthsClamped(date, amount) {
  const shifted = addMonths({ year: date.year, month: date.month, day: 1 }, amount);
  return {
    year: shifted.year,
    month: shifted.month,
    day: Math.min(date.day, daysInMonth(shifted.year, shifted.month))
  };
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function parseDate(value) {
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  return isValidDate(date) ? date : null;
}

function isValidDate(date) {
  return date.year > 0 && date.month >= 1 && date.month <= 12 &&
    date.day >= 1 && date.day <= daysInMonth(date.year, date.month);
}

function compareDates(left, right) {
  return formatDate(left).localeCompare(formatDate(right));
}

function formatDate(date) {
  return [
    String(date.year).padStart(4, "0"),
    String(date.month).padStart(2, "0"),
    String(date.day).padStart(2, "0")
  ].join("-");
}

module.exports = { resolveSalesSummaryDateIntent };
