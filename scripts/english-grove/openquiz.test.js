const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { wordLevel, parseOpenQuiz } = require("./openquiz.js");

function makeReadme({
  mastered = "Mastered: 896 words",
  streak = "<!-- OPENQUIZ_STREAK:26 -->",
  rank = "Trúc Cơ → Kết Đan  ⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣀⣀⣀⣀⣀⣀⣀⣀  74.67%  (896 / 1200 words)",
  total = "75 hrs 0 mins",
  days = '{"2026-12-10":[26,53],"2026-12-09":[0,0]}',
} = {}) {
  const rankBlock = rank === null
    ? ""
    : `<!-- VOCAB_RANK:START -->\n\`\`\`text\n${rank}\n\`\`\`\n<!-- VOCAB_RANK:END -->`;
  const daysComment = days === null ? "" : `<!-- OPENQUIZ_DAYS:${days} -->`;
  const streakLine = streak === null ? "" : streak;
  const studyBlock = total === null
    ? ""
    : [
        "```text",
        "⏱️ English Study Time",
        "",
        "Today        0 mins          0 words",
        "",
        "This Week    0 mins          0 words",
        "",
        `Total        ${total}`,
        "```",
      ].join("\n");

  return [
    "<!-- OPENQUIZ_STATS:START -->",
    mastered ?? "",
    streakLine,
    "",
    rankBlock,
    "",
    studyBlock,
    "",
    daysComment,
    "<!-- OPENQUIZ_STATS:END -->",
  ].join("\n");
}

function makeChartData({
  days = Array.from({ length: 7 }, (_, i) => ({
    date: `2026-12-${String(13 + i).padStart(2, "0")}`,
    day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][i],
    minutes: null,
    words: null,
  })),
  longestStreak = 71,
} = {}) {
  const data = {
    daily_goal_hours: 3,
    max_hours: 5,
    bar_opacity: 0.75,
    days,
  };
  if (longestStreak !== undefined) {
    data.longest_streak_days = longestStreak;
  }
  return data;
}

test("wordLevel maps boundary values accurately", () => {
  assert.deepEqual(
    [null, 0, 1, 25, 26, 50, 51, 100, 101].map(wordLevel),
    [null, 0, 1, 1, 2, 2, 3, 3, 4],
  );
  assert.equal(wordLevel(500), 4);
});

test("wordLevel rejects invalid values", () => {
  for (const invalid of [-1, -100, 1.5, 0.1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, undefined, "10", true, false, {}, []]) {
    assert.throws(() => wordLevel(invalid), /word/i);
  }
});

test("parseOpenQuiz parses stats, rank variants, and total time formats", () => {
  const parsed = parseOpenQuiz(makeReadme(), { "2026-12-10": [26, 53] }, makeChartData());
  assert.deepEqual(parsed.stats, {
    last7Days: { minutes: null, words: null },
    totalMinutes: 4500,
    mastered: 896,
    rank: { current: "Trúc Cơ", next: "Kết Đan", target: 1200, percent: 74.67 },
    bestStreak: 71,
  });

  const minsOnly = parseOpenQuiz(makeReadme({ total: "45 mins" }), {}, makeChartData());
  assert.equal(minsOnly.stats.totalMinutes, 45);

  const singular = parseOpenQuiz(makeReadme({ total: "1 hr 1 min" }), {}, makeChartData());
  assert.equal(singular.stats.totalMinutes, 61);

  const hoursOnly = parseOpenQuiz(makeReadme({ total: "2 hrs" }), {}, makeChartData());
  assert.equal(hoursOnly.stats.totalMinutes, 120);

  const maxRank = parseOpenQuiz(
    makeReadme({
      mastered: "Mastered: 10700 words",
      rank: "Chân Tiên  ⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿  100.00%  (10700 words) — Đã đạt rank cao nhất",
    }),
    {},
    makeChartData(),
  );
  assert.deepEqual(maxRank.stats.rank, {
    current: "Chân Tiên",
    next: null,
    target: null,
    percent: 100,
  });
});

test("parseOpenQuiz distinguishes null from 0 and sums recorded last7Days independently", () => {
  const allNull = parseOpenQuiz(makeReadme(), {}, makeChartData());
  assert.deepEqual(allNull.stats.last7Days, { minutes: null, words: null });

  const recordedZeroDays = makeChartData().days.map((d, idx) =>
    idx === 0 ? { ...d, minutes: 0, words: 0 } : d,
  );
  const recordedZero = parseOpenQuiz(makeReadme(), {}, makeChartData({ days: recordedZeroDays }));
  assert.deepEqual(recordedZero.stats.last7Days, { minutes: 0, words: 0 });

  const mixedDays = makeChartData().days.map((d, idx) => {
    if (idx === 1) return { ...d, minutes: 45, words: null };
    if (idx === 4) return { ...d, minutes: 50, words: null };
    return d;
  });
  const mixed = parseOpenQuiz(makeReadme(), {}, makeChartData({ days: mixedDays }));
  assert.deepEqual(mixed.stats.last7Days, { minutes: 95, words: null });

  const fullDays = makeChartData().days.map((d, idx) => ({
    ...d,
    minutes: idx * 10,
    words: idx * 5,
  }));
  const full = parseOpenQuiz(makeReadme(), {}, makeChartData({ days: fullDays }));
  assert.deepEqual(full.stats.last7Days, { minutes: 210, words: 105 });
});

test("parseOpenQuiz computes bestStreak from chartData and README OPENQUIZ_STREAK", () => {
  assert.equal(
    parseOpenQuiz(makeReadme({ streak: "<!-- OPENQUIZ_STREAK:26 -->" }), {}, makeChartData({ longestStreak: 71 })).stats.bestStreak,
    71,
  );
  assert.equal(
    parseOpenQuiz(makeReadme({ streak: "<!-- OPENQUIZ_STREAK:80 -->" }), {}, makeChartData({ longestStreak: 71 })).stats.bestStreak,
    80,
  );
  assert.equal(
    parseOpenQuiz(makeReadme({ streak: null }), {}, makeChartData({ longestStreak: 71 })).stats.bestStreak,
    71,
  );
  assert.equal(
    parseOpenQuiz(makeReadme({ streak: "<!-- OPENQUIZ_STREAK:26 -->" }), {}, makeChartData({ longestStreak: null })).stats.bestStreak,
    26,
  );
  assert.throws(
    () => parseOpenQuiz(makeReadme({ streak: null }), {}, makeChartData({ longestStreak: null })),
    /streak/i,
  );
});

test("parseOpenQuiz merges history and OPENQUIZ_DAYS without mutating history, inventing 0, or duplicating dates", () => {
  const inputHistory = {
    "2026-10-19": [32, null],
    "2026-10-20": [null, 25],
    "2026-10-28": [78, 0],
    "2026-12-10": [26, 53],
  };
  const readme = makeReadme({
    days: JSON.stringify({
      "2026-10-20": [40, 99],
      "2026-10-28": [78, 72],
      "2026-12-09": [0, 0],
      "2026-12-10": [26, 53],
      "2026-12-11": [null, null],
    }),
  });

  const result = parseOpenQuiz(readme, inputHistory, makeChartData());

  // History stays separate from README OPENQUIZ_DAYS and is not mutated.
  assert.deepEqual(result.history, {
    "2026-10-19": [32, null],
    "2026-10-20": [null, 25],
    "2026-10-28": [78, 0],
    "2026-12-10": [26, 53],
  });
  assert.notEqual(result.history, inputHistory);
  assert.notEqual(result.history["2026-10-28"], inputHistory["2026-10-28"]);

  // Activity merges with JSON precedence (0 beats README 72; null filled by README; missing stays null; [null, null] skipped).
  assert.deepEqual(result.activity, [
    { date: "2026-12-10", minutes: 26, words: 53 },
    { date: "2026-12-09", minutes: 0, words: 0 },
    { date: "2026-10-28", minutes: 78, words: 0 },
    { date: "2026-10-20", minutes: 40, words: 25 },
    { date: "2026-10-19", minutes: 32, words: null },
  ]);

  // Verify JSON [32, null] filled when README has [32, 10]
  const filled = parseOpenQuiz(
    makeReadme({ days: JSON.stringify({ "2026-10-19": [32, 10] }) }),
    { "2026-10-19": [32, null] },
    makeChartData(),
  );
  assert.deepEqual(filled.history["2026-10-19"], [32, null]);
  assert.deepEqual(filled.activity, [{ date: "2026-10-19", minutes: 32, words: 10 }]);
});

test("parseOpenQuiz rejects missing or malformed README blocks", () => {
  assert.throws(() => parseOpenQuiz(null, {}, makeChartData()), /readme/i);
  assert.throws(() => parseOpenQuiz("no markers here", {}, makeChartData()), /OPENQUIZ_STATS/);
  assert.throws(() => parseOpenQuiz(makeReadme({ mastered: "" }), {}, makeChartData()), /Mastered/i);
  assert.throws(() => parseOpenQuiz(makeReadme({ rank: null }), {}, makeChartData()), /VOCAB_RANK/);
  assert.throws(() => parseOpenQuiz(makeReadme({ rank: "malformed rank" }), {}, makeChartData()), /VOCAB_RANK/);
  assert.throws(() => parseOpenQuiz(makeReadme({ total: null }), {}, makeChartData()), /Total|Study Time/i);
  assert.throws(() => parseOpenQuiz(makeReadme({ total: "not a duration" }), {}, makeChartData()), /Total/i);
  assert.throws(() => parseOpenQuiz(makeReadme({ streak: "<!-- OPENQUIZ_STREAK:abc -->" }), {}, makeChartData()), /OPENQUIZ_STREAK/);
  assert.throws(() => parseOpenQuiz(makeReadme({ days: "{bad json}" }), {}, makeChartData()), /OPENQUIZ_DAYS/);
  assert.throws(() => parseOpenQuiz(makeReadme({ days: '{"2026-02-30":[10,5]}' }), {}, makeChartData()), /OPENQUIZ_DAYS/);
  assert.throws(() => parseOpenQuiz(makeReadme({ days: '{"2026-12-10":[-1,5]}' }), {}, makeChartData()), /OPENQUIZ_DAYS/);
});

test("parseOpenQuiz rejects malformed history and chartData", () => {
  const readme = makeReadme();
  const chart = makeChartData();

  for (const badHistory of [
    null,
    [],
    "not-an-object",
    { "2026-02-30": [10, 5] },
    { "not-a-date": [10, 5] },
    { "2026-10-19": [null, null] },
    { "2026-10-19": [10] },
    { "2026-10-19": [10, 5, 1] },
    { "2026-10-19": [-1, 5] },
    { "2026-10-19": [10, 2.5] },
    { "2026-10-19": ["10", 5] },
    { "2026-10-19": [true, 5] },
  ]) {
    assert.throws(() => parseOpenQuiz(readme, badHistory, chart), /history/i);
  }

  for (const badChart of [
    null,
    [],
    {},
    { days: [] },
    makeChartData({ days: makeChartData().days.slice(0, 6) }),
    makeChartData({ days: [...makeChartData().days, { minutes: 0, words: 0 }] }),
    makeChartData({ days: makeChartData().days.map((d, i) => (i === 0 ? { ...d, minutes: -5 } : d)) }),
    makeChartData({ days: makeChartData().days.map((d, i) => (i === 0 ? { ...d, words: 1.2 } : d)) }),
    makeChartData({ days: makeChartData().days.map((d, i) => (i === 0 ? { date: "2026-12-13" } : d)) }),
    makeChartData({ days: makeChartData().days.map((d, i) => (i === 0 ? { ...d, date: "2026-02-30" } : d)) }),
    makeChartData({ longestStreak: -1 }),
    makeChartData({ longestStreak: 1.5 }),
    makeChartData({ longestStreak: "71" }),
  ]) {
    assert.throws(() => parseOpenQuiz(readme, {}, badChart), /chartData|days|streak/i);
  }
});

test("integration: parses real repository README.md, openquiz-history.json, and data.json", () => {
  const repoRoot = path.resolve(__dirname, "..", "..");
  const readme = fs.readFileSync(path.join(repoRoot, "README.md"), "utf8");
  const history = JSON.parse(fs.readFileSync(path.join(repoRoot, "assets", "openquiz-history.json"), "utf8"));
  const chartData = JSON.parse(fs.readFileSync(path.join(repoRoot, "assets", "english-study-chart", "data.json"), "utf8"));

  const result = parseOpenQuiz(readme, history, chartData);

  assert.ok(Number.isInteger(result.stats.totalMinutes) && result.stats.totalMinutes > 0);
  assert.ok(Number.isInteger(result.stats.mastered) && result.stats.mastered >= 0);
  assert.ok(
    Number.isInteger(result.stats.bestStreak) &&
      result.stats.bestStreak >= (chartData.longest_streak_days ?? 0),
  );
  assert.equal(typeof result.stats.rank.current, "string");
  assert.ok(result.stats.rank.current.length > 0);
  assert.ok(result.stats.rank.percent >= 0 && result.stats.rank.percent <= 100);

  const expectedMinutes = chartData.days.some((d) => d.minutes !== null)
    ? chartData.days.reduce((sum, d) => sum + (d.minutes ?? 0), 0)
    : null;
  const expectedWords = chartData.days.some((d) => d.words !== null)
    ? chartData.days.reduce((sum, d) => sum + (d.words ?? 0), 0)
    : null;
  assert.deepEqual(result.stats.last7Days, {
    minutes: expectedMinutes,
    words: expectedWords,
  });

  assert.deepEqual(result.history["2026-10-19"], [32, null]);
  assert.deepEqual(result.history["2026-10-28"], [78, 0]);
  assert.deepEqual(result.history["2026-11-30"], [90, 104]);

  // Activity is sorted descending with unique dates.
  const dates = result.activity.map((row) => row.date);
  assert.equal(new Set(dates).size, dates.length);
  assert.deepEqual(dates, [...dates].sort().reverse());

  const byDate = new Map(result.activity.map((row) => [row.date, row]));
  for (const [date, [minutes, words]] of Object.entries(result.history)) {
    const row = byDate.get(date);
    assert.ok(row, `Expected activity row for ${date}`);
    if (minutes !== null) assert.equal(row.minutes, minutes);
    if (words !== null) assert.equal(row.words, words);
  }
  assert.deepEqual(byDate.get("2026-10-28"), { date: "2026-10-28", minutes: 78, words: 0 });
  assert.deepEqual(byDate.get("2026-10-19"), { date: "2026-10-19", minutes: 32, words: null });
  assert.deepEqual(byDate.get("2026-11-30"), { date: "2026-11-30", minutes: 90, words: 104 });
});
