const STATS_START = "<!-- OPENQUIZ_STATS:START -->";
const STATS_END = "<!-- OPENQUIZ_STATS:END -->";
const RANK_START = "<!-- VOCAB_RANK:START -->";
const RANK_END = "<!-- VOCAB_RANK:END -->";

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeInt(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isValidIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function wordLevel(words) {
  if (words === null) {
    return null;
  }
  if (!isNonNegativeInt(words)) {
    throw new Error(`Invalid word count: expected non-negative integer or null, got ${String(words)}`);
  }
  if (words === 0) return 0;
  if (words <= 25) return 1;
  if (words <= 50) return 2;
  if (words <= 100) return 3;
  return 4;
}

function extractBlock(text, startTag, endTag, label) {
  const start = text.indexOf(startTag);
  const end = start === -1 ? -1 : text.indexOf(endTag, start + startTag.length);
  if (start === -1 || end === -1) {
    throw new Error(`Missing ${label} markers in README.`);
  }
  return text.slice(start + startTag.length, end);
}

function parseDurationMinutes(raw) {
  const trimmed = raw.trim();
  const match = trimmed.match(/^(?:(\d+)\s+hrs?(?:\s+(\d+)\s+mins?)?|(\d+)\s+mins?)$/i);
  if (!match) {
    throw new Error(`Malformed Total study duration in README: "${trimmed}".`);
  }
  if (match[3] !== undefined) {
    return Number(match[3]);
  }
  const hours = Number(match[1]);
  const mins = match[2] !== undefined ? Number(match[2]) : 0;
  return hours * 60 + mins;
}

function parseRank(section) {
  const block = extractBlock(section, RANK_START, RANK_END, "VOCAB_RANK");
  const normalMatch = block.match(
    /^[ \t]*([^\n`]+?)\s*→\s*([^\n`]+?)\s+[⣿⣀]+\s+(\d+(?:\.\d+)?)%\s+\(\s*\d+\s*\/\s*(\d+)\s+words?\s*\)/m,
  );
  if (normalMatch) {
    const current = normalMatch[1].trim();
    const next = normalMatch[2].trim();
    const percent = Number(normalMatch[3]);
    const target = Number(normalMatch[4]);
    if (!current || !next || !Number.isFinite(percent) || percent < 0 || percent > 100 || !isNonNegativeInt(target)) {
      throw new Error("Malformed VOCAB_RANK entry in README.");
    }
    return { current, next, target, percent };
  }

  const maxMatch = block.match(
    /^[ \t]*([^\n`]+?)\s+[⣿⣀]+\s+(\d+(?:\.\d+)?)%\s+\(\s*\d+\s+words?\s*\)/m,
  );
  if (maxMatch) {
    const current = maxMatch[1].trim();
    const percent = Number(maxMatch[2]);
    if (!current || !Number.isFinite(percent) || percent < 0 || percent > 100) {
      throw new Error("Malformed VOCAB_RANK entry in README.");
    }
    return { current, next: null, target: null, percent };
  }

  throw new Error("Malformed VOCAB_RANK block in README.");
}

function validateDayMap(rawMap, label, { rejectBothNull = false } = {}) {
  if (!isPlainObject(rawMap)) {
    throw new Error(`Invalid ${label}: expected a plain object.`);
  }
  const cleaned = {};
  for (const [date, values] of Object.entries(rawMap)) {
    if (!isValidIsoDate(date)) {
      throw new Error(`Invalid ${label} date key: "${date}".`);
    }
    if (!Array.isArray(values) || values.length !== 2) {
      throw new Error(`Invalid ${label} entry for ${date}: expected [minutes, words].`);
    }
    const [minutes, words] = values;
    if (minutes !== null && !isNonNegativeInt(minutes)) {
      throw new Error(`Invalid ${label} minutes for ${date}.`);
    }
    if (words !== null && !isNonNegativeInt(words)) {
      throw new Error(`Invalid ${label} words for ${date}.`);
    }
    if (rejectBothNull && minutes === null && words === null) {
      throw new Error(`Invalid ${label} entry for ${date}: [null, null] is not allowed.`);
    }
    cleaned[date] = [minutes, words];
  }
  return cleaned;
}

function parseOpenQuizDays(section) {
  if (!/<!--\s*OPENQUIZ_DAYS:/.test(section)) {
    return {};
  }
  const match = section.match(/<!--\s*OPENQUIZ_DAYS:([\s\S]*?)-->/);
  if (!match) {
    throw new Error("Malformed OPENQUIZ_DAYS comment in README.");
  }
  let parsed;
  try {
    parsed = JSON.parse(match[1].trim());
  } catch (error) {
    throw new Error(`Invalid OPENQUIZ_DAYS JSON in README: ${error.message}`);
  }
  return validateDayMap(parsed, "OPENQUIZ_DAYS");
}

function parseChartData(chartData) {
  if (!isPlainObject(chartData)) {
    throw new Error("Invalid chartData: expected a plain object.");
  }
  if (!Array.isArray(chartData.days) || chartData.days.length !== 7) {
    throw new Error("Invalid chartData: days must be an array of length 7.");
  }

  let hasMinutes = false;
  let hasWords = false;
  let minutesSum = 0;
  let wordsSum = 0;

  for (const [index, day] of chartData.days.entries()) {
    if (!isPlainObject(day)) {
      throw new Error(`Invalid chartData.days[${index}]: expected an object.`);
    }
    if (day.date !== undefined && !isValidIsoDate(day.date)) {
      throw new Error(`Invalid chartData.days[${index}].date: "${String(day.date)}".`);
    }
    if (day.minutes !== null && !isNonNegativeInt(day.minutes)) {
      throw new Error(`Invalid chartData.days[${index}].minutes: expected non-negative integer or null.`);
    }
    if (day.words !== null && !isNonNegativeInt(day.words)) {
      throw new Error(`Invalid chartData.days[${index}].words: expected non-negative integer or null.`);
    }
    if (day.minutes !== null) {
      hasMinutes = true;
      minutesSum += day.minutes;
    }
    if (day.words !== null) {
      hasWords = true;
      wordsSum += day.words;
    }
  }

  let chartStreak = null;
  if (chartData.longest_streak_days !== undefined && chartData.longest_streak_days !== null) {
    if (!isNonNegativeInt(chartData.longest_streak_days)) {
      throw new Error("Invalid chartData.longest_streak_days: expected non-negative integer.");
    }
    chartStreak = chartData.longest_streak_days;
  }

  return {
    last7Days: {
      minutes: hasMinutes ? minutesSum : null,
      words: hasWords ? wordsSum : null,
    },
    chartStreak,
  };
}

function parseOpenQuiz(readme, history, chartData) {
  if (typeof readme !== "string") {
    throw new Error("Invalid readme: expected a string.");
  }

  const section = extractBlock(readme, STATS_START, STATS_END, "OPENQUIZ_STATS");

  const masteredMatch = section.match(/^[ \t]*Mastered:\s*(\d+)\s*words?[ \t]*$/im);
  if (!masteredMatch) {
    throw new Error("Missing Mastered word count in OPENQUIZ_STATS section.");
  }
  const mastered = Number(masteredMatch[1]);

  const rank = parseRank(section);

  const studyBlockMatch = section.match(/```text\r?\n⏱️ English Study Time\r?\n([\s\S]*?)\r?\n```/);
  if (!studyBlockMatch) {
    throw new Error("Missing English Study Time block in OPENQUIZ_STATS section.");
  }
  const totalMatch = studyBlockMatch[1].match(/^[ \t]*Total[ \t]+(.+?)[ \t]*$/m);
  if (!totalMatch) {
    throw new Error("Missing Total line in English Study Time block.");
  }
  const totalMinutes = parseDurationMinutes(totalMatch[1]);

  let readmeStreak = null;
  if (/<!--\s*OPENQUIZ_STREAK:/i.test(section)) {
    const streakMatch = section.match(/<!--\s*OPENQUIZ_STREAK:\s*(.*?)\s*-->/i);
    if (!streakMatch || !/^\d+$/.test(streakMatch[1])) {
      throw new Error("Malformed OPENQUIZ_STREAK comment in README.");
    }
    readmeStreak = Number(streakMatch[1]);
  }

  const readmeDays = parseOpenQuizDays(section);
  const cleanHistory = validateDayMap(history, "history", { rejectBothNull: true });
  const { last7Days, chartStreak } = parseChartData(chartData);

  const streakCandidates = [chartStreak, readmeStreak].filter((value) => value !== null);
  if (streakCandidates.length === 0) {
    throw new Error("Missing best streak: neither chartData.longest_streak_days nor README OPENQUIZ_STREAK is available.");
  }
  const bestStreak = Math.max(...streakCandidates);

  const allDates = new Set([...Object.keys(cleanHistory), ...Object.keys(readmeDays)]);
  const activity = [];
  for (const date of allDates) {
    const [hMinutes, hWords] = cleanHistory[date] ?? [null, null];
    const [rMinutes, rWords] = readmeDays[date] ?? [null, null];
    const minutes = hMinutes !== null ? hMinutes : rMinutes;
    const words = hWords !== null ? hWords : rWords;
    if (minutes === null && words === null) {
      continue;
    }
    activity.push({ date, minutes, words });
  }
  activity.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  return {
    stats: {
      last7Days,
      totalMinutes,
      mastered,
      rank,
      bestStreak,
    },
    history: cleanHistory,
    activity,
  };
}

module.exports = { wordLevel, parseOpenQuiz };
