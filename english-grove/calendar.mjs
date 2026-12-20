const DAY_MS = 86_400_000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const VN_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function parseIsoDate(isoDate) {
  if (typeof isoDate !== "string") {
    throw new RangeError(`Invalid ISO date: ${isoDate}`);
  }
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) {
    throw new RangeError(`Invalid ISO date: ${isoDate}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const dt = new Date(ms);
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid calendar date: ${isoDate}`);
  }
  return ms;
}

function isIsoDate(value) {
  if (typeof value !== "string") return false;
  const match = ISO_DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function toIsoDate(utcMs) {
  return new Date(utcMs).toISOString().slice(0, 10);
}

function fallbackWordLevel(words) {
  if (words == null) return 0;
  if (words <= 0) return 0;
  if (words <= 25) return 1;
  if (words <= 50) return 2;
  if (words <= 100) return 3;
  return 4;
}

export function addDays(isoDate, delta) {
  if (!Number.isInteger(delta)) {
    throw new RangeError(`Invalid day delta: ${delta}`);
  }
  return toIsoDate(parseIsoDate(isoDate) + delta * DAY_MS);
}

export function daysEndingOn(isoDate) {
  const endMs = parseIsoDate(isoDate);
  const startMs = endMs - 6 * DAY_MS;
  return Array.from({ length: 7 }, (_, i) => toIsoDate(startMs + i * DAY_MS));
}

export function todayInVietnam(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) {
    throw new RangeError("Invalid date");
  }
  const parts = VN_DATE_FORMATTER.formatToParts(d);
  let year = "";
  let month = "";
  let day = "";
  for (const part of parts) {
    if (part.type === "year") year = part.value;
    else if (part.type === "month") month = part.value;
    else if (part.type === "day") day = part.value;
  }
  return `${year}-${month}-${day}`;
}

export function formatDateVN(isoDate) {
  parseIsoDate(isoDate);
  const [year, month, day] = isoDate.split("-");
  return `${day}/${month}/${year}`;
}

export function shortDateVN(isoDate) {
  parseIsoDate(isoDate);
  const [, month, day] = isoDate.split("-");
  return `${day}/${month}`;
}

export function formatMinutesVN(minutes) {
  if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes < 0) {
    throw new RangeError(`Invalid minutes: ${minutes}`);
  }
  const total = Math.floor(minutes);
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours > 0 && mins > 0) return `${hours} giờ ${mins} phút`;
  if (hours > 0) return `${hours} giờ`;
  return `${mins} phút`;
}

export function forestBounds(index, today = todayInVietnam()) {
  parseIsoDate(today);
  const historyKeys = Object.keys(index?.history || {}).filter(isIsoDate).sort();
  const lessonDates = (index?.lessons || []).map((lesson) => lesson?.date).filter(isIsoDate);

  const years = [...historyKeys, ...lessonDates].map((d) => Number(d.slice(0, 4)));
  const earliestYear = years.length > 0 ? Math.min(...years) : Number(today.slice(0, 4));
  const leftBound = `${String(earliestYear).padStart(4, "0")}-01-01`;
  const rightBound = historyKeys.length > 0 ? historyKeys[historyKeys.length - 1] : today;

  const minCandidate = addDays(leftBound, 6);
  const minEndDate = rightBound < minCandidate ? rightBound : minCandidate;

  return {
    leftBound,
    rightBound,
    minEndDate,
    defaultEndDate: rightBound,
  };
}

export function canShiftForest(endDate, bounds) {
  parseIsoDate(endDate);
  parseIsoDate(bounds.minEndDate);
  parseIsoDate(bounds.rightBound);
  return {
    canLeft: endDate > bounds.minEndDate,
    canRight: endDate < bounds.rightBound,
  };
}

export function shiftForestDate(endDate, delta, bounds) {
  parseIsoDate(endDate);
  parseIsoDate(bounds.minEndDate);
  parseIsoDate(bounds.rightBound);
  if (!Number.isInteger(delta)) {
    throw new RangeError(`Invalid day delta: ${delta}`);
  }
  if (delta === 0) return null;
  if (delta > 0 && endDate >= bounds.rightBound) return null;
  if (delta < 0 && endDate <= bounds.minEndDate) return null;

  let next = addDays(endDate, delta);
  if (next < bounds.minEndDate) next = bounds.minEndDate;
  if (next > bounds.rightBound) next = bounds.rightBound;
  return next === endDate ? null : next;
}

export function treeScale(minutes) {
  return Math.min(1.05, 0.45 + (Math.min(Math.max(minutes || 0, 0), 300) / 300) * 0.6);
}

export function buildForestWindow(endDate, history) {
  const dates = daysEndingOn(endDate);
  const startDate = dates[0];
  const days = dates.map((date) => {
    const rawMinutes = history?.[date]?.[0];
    const minutes =
      typeof rawMinutes === "number" && Number.isFinite(rawMinutes) ? rawMinutes : null;
    const hasTree = minutes !== null && minutes > 0;
    const isGolden = minutes !== null && minutes > 180;
    const scale = hasTree ? treeScale(minutes) : 0;
    const tooltip = `${formatDateVN(date)} · ${
      minutes === null ? "Chưa ghi nhận" : formatMinutesVN(minutes)
    }`;
    return {
      date,
      label: shortDateVN(date),
      minutes,
      hasTree,
      isGolden,
      scale,
      tooltip,
    };
  });

  return {
    startDate,
    endDate,
    rangeLabel: `${formatDateVN(startDate)} – ${formatDateVN(endDate)}`,
    days,
    isEmpty: days.every((day) => day.minutes === null),
  };
}

export function heatmapYears(history, today = todayInVietnam()) {
  parseIsoDate(today);
  const currentYear = Number(today.slice(0, 4));
  const historyKeys = Object.keys(history || {}).filter(isIsoDate);
  if (historyKeys.length === 0) return [currentYear];

  const earliestYear = Math.min(...historyKeys.map((d) => Number(d.slice(0, 4))));
  if (earliestYear > currentYear) return [currentYear];

  const years = [];
  for (let year = currentYear; year >= earliestYear; year -= 1) {
    years.push(year);
  }
  return years;
}

export function buildHeatmap(year, history, levels, today = todayInVietnam()) {
  if (!Number.isInteger(year) || year < 1 || year > 9999) {
    throw new RangeError(`Invalid year: ${year}`);
  }
  parseIsoDate(today);
  const currentYear = Number(today.slice(0, 4));
  const yearStr = String(year).padStart(4, "0");
  const startDate = `${yearStr}-01-01`;

  if (year > currentYear) {
    return {
      year,
      startDate,
      endDate: null,
      cols: 0,
      width: 0,
      months: [],
      cells: [],
      studiedDays: 0,
    };
  }

  const endDate = year < currentYear ? `${yearStr}-12-31` : today;
  const janMs = parseIsoDate(startDate);
  const endMs = parseIsoDate(endDate);
  const offset = (new Date(janMs).getUTCDay() + 6) % 7;
  const totalDays = Math.round((endMs - janMs) / DAY_MS) + 1;
  const cols = Math.floor((totalDays - 1 + offset) / 7) + 1;
  const width = cols * 15 - 3;

  const months = [];
  const cells = [];
  let studiedDays = 0;

  for (let i = 0; i < totalDays; i += 1) {
    const date = toIsoDate(janMs + i * DAY_MS);
    const pos = i + offset;
    const col = Math.floor(pos / 7);
    const row = pos % 7;

    if (date.endsWith("-01")) {
      const month = Number(date.slice(5, 7));
      months.push({ month, label: `T${month}`, col, leftPx: col * 15 });
    }

    const rawWords = history?.[date]?.[1];
    const words =
      typeof rawWords === "number" && Number.isFinite(rawWords) ? rawWords : null;
    const hasLevelKey =
      levels != null && Object.prototype.hasOwnProperty.call(levels, date);
    const level = hasLevelKey
      ? (levels[date] ?? 0)
      : words !== null && words > 0
        ? fallbackWordLevel(words)
        : 0;

    if (words !== null && words > 0) {
      studiedDays += 1;
    }

    const tooltip = `${formatDateVN(date)} · ${
      words === null ? "Chưa ghi nhận" : `${words} từ`
    }`;
    cells.push({ date, col, row, words, level, tooltip });
  }

  return {
    year,
    startDate,
    endDate,
    cols,
    width,
    months,
    cells,
    studiedDays,
  };
}
