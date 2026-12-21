const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { test } = require("node:test");
const { wordLevel } = require("./openquiz.js");

const REPO_ROOT = path.resolve(__dirname, "../..");
const CALENDAR_URL = pathToFileURL(path.join(REPO_ROOT, "english-grove/calendar.mjs")).href;
const REAL_HISTORY_PATH = path.join(REPO_ROOT, "assets/openquiz-history.json");

let modPromise;
function loadCalendar() {
  if (!modPromise) {
    modPromise = import(CALENDAR_URL);
  }
  return modPromise;
}

function loadRealHistory() {
  return JSON.parse(fs.readFileSync(REAL_HISTORY_PATH, "utf8"));
}

function buildLevels(history) {
  const levels = {};
  for (const [date, entry] of Object.entries(history)) {
    levels[date] = wordLevel(entry[1]);
  }
  return levels;
}

test("daysEndingOn returns 7 consecutive ISO dates across year and leap-year boundaries", async () => {
  const { daysEndingOn } = await loadCalendar();

  assert.deepEqual(daysEndingOn("2026-01-01"), [
    "2025-12-26",
    "2025-12-27",
    "2025-12-28",
    "2025-12-29",
    "2025-12-30",
    "2025-12-31",
    "2026-01-01",
  ]);

  assert.deepEqual(daysEndingOn("2028-02-29"), [
    "2028-02-23",
    "2028-02-24",
    "2028-02-25",
    "2028-02-26",
    "2028-02-27",
    "2028-02-28",
    "2028-02-29",
  ]);

  assert.deepEqual(daysEndingOn("2026-03-02"), [
    "2026-02-24",
    "2026-02-25",
    "2026-02-26",
    "2026-02-27",
    "2026-02-28",
    "2026-03-01",
    "2026-03-02",
  ]);
});

test("daysEndingOn rejects invalid ISO dates", async () => {
  const { daysEndingOn } = await loadCalendar();

  for (const bad of ["", "2026-02-29", "2026-13-01", "2026-04-31", "20-12-2026", null, undefined]) {
    assert.throws(() => daysEndingOn(bad));
  }
});

test("todayInVietnam, formatDateVN, shortDateVN, and formatMinutesVN format correctly", async () => {
  const { todayInVietnam, formatDateVN, shortDateVN, formatMinutesVN } = await loadCalendar();

  assert.equal(todayInVietnam(new Date("2026-12-19T16:59:59Z")), "2026-12-19");
  assert.equal(todayInVietnam(new Date("2026-12-19T17:00:00Z")), "2026-12-20");

  assert.equal(formatDateVN("2026-11-30"), "30/11/2026");
  assert.equal(shortDateVN("2026-11-30"), "30/11");

  assert.equal(formatMinutesVN(0), "0 phút");
  assert.equal(formatMinutesVN(49), "49 phút");
  assert.equal(formatMinutesVN(60), "1 giờ");
  assert.equal(formatMinutesVN(180), "3 giờ");
  assert.equal(formatMinutesVN(325), "5 giờ 25 phút");
});

test("empty history defaults to 7 days ending on today with isEmpty true", async () => {
  const { forestBounds, buildForestWindow, canShiftForest } = await loadCalendar();

  const bounds = forestBounds({ history: {}, lessons: [] }, "2026-12-20");
  assert.deepEqual(bounds, {
    leftBound: "2026-01-01",
    rightBound: "2026-12-20",
    minEndDate: "2026-01-07",
    defaultEndDate: "2026-12-20",
  });

  const win = buildForestWindow(bounds.defaultEndDate, {});
  assert.equal(win.startDate, "2026-12-14");
  assert.equal(win.endDate, "2026-12-20");
  assert.equal(win.rangeLabel, "14/12/2026 – 20/12/2026");
  assert.equal(win.isEmpty, true);
  assert.equal(win.days.length, 7);
  for (const day of win.days) {
    assert.equal(day.minutes, null);
    assert.equal(day.hasTree, false);
    assert.equal(day.isGolden, false);
    assert.equal(day.scale, 0);
    assert.match(day.tooltip, /^\d{2}\/\d{2}\/\d{4} · Chưa ghi nhận$/);
  }
  assert.deepEqual(canShiftForest(bounds.defaultEndDate, bounds), {
    canLeft: true,
    canRight: false,
  });
});

test("forestBounds uses 01/01 of earliest year across history and lessons, and clamps when rightBound is near Jan 1", async () => {
  const { forestBounds, shiftForestDate, canShiftForest } = await loadCalendar();

  const bounds = forestBounds(
    {
      history: { "2026-09-01": [null, 25], "2026-12-10": [26, 53] },
      lessons: [{ date: "2025-09-07" }, { date: "2026-11-30" }],
    },
    "2026-12-20"
  );
  assert.deepEqual(bounds, {
    leftBound: "2025-01-01",
    rightBound: "2026-12-10",
    minEndDate: "2025-01-07",
    defaultEndDate: "2026-12-10",
  });

  // At right bound
  assert.deepEqual(canShiftForest("2026-12-10", bounds), { canLeft: true, canRight: false });
  assert.equal(shiftForestDate("2026-12-10", 1, bounds), null);
  assert.equal(shiftForestDate("2026-12-10", -1, bounds), "2026-12-09");
  assert.equal(shiftForestDate("2026-12-08", 5, bounds), "2026-12-10");

  // At left bound (minEndDate)
  assert.deepEqual(canShiftForest("2025-01-07", bounds), { canLeft: false, canRight: true });
  assert.equal(shiftForestDate("2025-01-07", -1, bounds), null);
  assert.equal(shiftForestDate("2025-01-07", 1, bounds), "2025-01-08");
  assert.equal(shiftForestDate("2025-01-09", -5, bounds), "2025-01-07");

  // Early January clamp: rightBound < leftBound + 6 days
  const earlyBounds = forestBounds({ history: {}, lessons: [] }, "2026-01-03");
  assert.deepEqual(earlyBounds, {
    leftBound: "2026-01-01",
    rightBound: "2026-01-03",
    minEndDate: "2026-01-03",
    defaultEndDate: "2026-01-03",
  });
  assert.deepEqual(canShiftForest("2026-01-03", earlyBounds), { canLeft: false, canRight: false });
  assert.equal(shiftForestDate("2026-01-03", -1, earlyBounds), null);
  assert.equal(shiftForestDate("2026-01-03", 1, earlyBounds), null);
});

test("buildForestWindow distinguishes minutes null vs 0, ignores words-only days, and enforces green/gold thresholds", async () => {
  const { buildForestWindow, treeScale } = await loadCalendar();

  const history = {
    "2026-10-01": [null, 50], // words > 0 but minutes null -> no tree, Chưa ghi nhận
    "2026-10-02": [0, 10],    // 0 mins -> no tree, 0 phút
    "2026-10-03": [1, 0],     // 1 min -> green tree
    "2026-10-04": [180, 40],  // exactly 3h -> green tree
    "2026-10-05": [181, 40],  // > 3h -> golden tree
    "2026-10-06": [300, 100], // 5h cap
    "2026-10-07": [420, 100], // > 5h still capped at 1.05
  };

  const win = buildForestWindow("2026-10-07", history);
  assert.equal(win.isEmpty, false);

  const byDate = Object.fromEntries(win.days.map((d) => [d.date, d]));

  assert.equal(byDate["2026-10-01"].hasTree, false);
  assert.equal(byDate["2026-10-01"].isGolden, false);
  assert.equal(byDate["2026-10-01"].scale, 0);
  assert.equal(byDate["2026-10-01"].tooltip, "01/10/2026 · Chưa ghi nhận");

  assert.equal(byDate["2026-10-02"].hasTree, false);
  assert.equal(byDate["2026-10-02"].isGolden, false);
  assert.equal(byDate["2026-10-02"].scale, 0);
  assert.equal(byDate["2026-10-02"].tooltip, "02/10/2026 · 0 phút");

  assert.equal(byDate["2026-10-03"].hasTree, true);
  assert.equal(byDate["2026-10-03"].isGolden, false);
  assert.equal(byDate["2026-10-03"].scale, treeScale(1));

  assert.equal(byDate["2026-10-04"].hasTree, true);
  assert.equal(byDate["2026-10-04"].isGolden, false);
  assert.equal(byDate["2026-10-04"].tooltip, "04/10/2026 · 3 giờ");

  assert.equal(byDate["2026-10-05"].hasTree, true);
  assert.equal(byDate["2026-10-05"].isGolden, true);
  assert.equal(byDate["2026-10-05"].tooltip, "05/10/2026 · 3 giờ 1 phút");

  assert.equal(byDate["2026-10-06"].scale, 1.05);
  assert.equal(byDate["2026-10-07"].scale, 1.05);
  assert.ok(byDate["2026-10-05"].scale > byDate["2026-10-04"].scale);
  assert.ok(byDate["2026-10-04"].scale > byDate["2026-10-03"].scale);

  // Window where every day has words > 0 but minutes === null must still be isEmpty: true
  const wordsOnlyWin = buildForestWindow("2026-09-07", {
    "2026-09-01": [null, 25],
    "2026-09-02": [null, 14],
    "2026-09-03": [null, 10],
  });
  assert.equal(wordsOnlyWin.isEmpty, true);
  assert.equal(wordsOnlyWin.days.every((d) => !d.hasTree), true);
});

test("real snapshot Forest windows: 2026-12-04..2026-12-10 and 2026-11-20..2026-11-26", async () => {
  const { forestBounds, buildForestWindow, canShiftForest, shiftForestDate } = await loadCalendar();
  const history = Object.fromEntries(
    Object.entries(loadRealHistory()).filter(([d]) => d <= "2026-12-10"),
  );

  const bounds = forestBounds({ history, lessons: [{ date: "2025-09-07" }] }, "2026-12-20");
  assert.equal(bounds.defaultEndDate, "2026-12-10");
  assert.equal(bounds.rightBound, "2026-12-10");
  assert.equal(bounds.leftBound, "2025-01-01");
  assert.deepEqual(canShiftForest(bounds.defaultEndDate, bounds), {
    canLeft: true,
    canRight: false,
  });

  const latestWin = buildForestWindow(bounds.defaultEndDate, history);
  assert.equal(latestWin.rangeLabel, "04/12/2026 – 10/12/2026");
  assert.equal(latestWin.isEmpty, false);

  const trees = latestWin.days.filter((d) => d.hasTree);
  assert.deepEqual(
    trees.map((d) => d.date),
    ["2026-12-04", "2026-12-06", "2026-12-10"]
  );
  assert.equal(trees.every((d) => !d.isGolden), true);
  assert.ok(trees[0].scale > trees[1].scale);
  assert.ok(trees[1].scale > trees[2].scale);

  // Golden week: 2026-11-20..2026-11-26
  const novWin = buildForestWindow("2026-11-26", history);
  assert.equal(novWin.rangeLabel, "20/11/2026 – 26/11/2026");
  const byDate = Object.fromEntries(novWin.days.map((d) => [d.date, d]));

  assert.equal(byDate["2026-11-20"].isGolden, true);
  assert.equal(byDate["2026-11-24"].isGolden, true);
  assert.equal(byDate["2026-11-25"].isGolden, true);
  assert.ok(byDate["2026-11-24"].scale > byDate["2026-11-25"].scale);
  assert.ok(byDate["2026-11-25"].scale > byDate["2026-11-20"].scale);

  for (const greenDate of ["2026-11-21", "2026-11-22", "2026-11-23", "2026-11-26"]) {
    assert.equal(byDate[greenDate].hasTree, true);
    assert.equal(byDate[greenDate].isGolden, false);
  }

  // Shifting left by 1 day keeps each tree's properties identical
  const shiftedEnd = shiftForestDate("2026-11-26", -1, bounds);
  assert.equal(shiftedEnd, "2026-11-25");
  const shiftedWin = buildForestWindow(shiftedEnd, history);
  const shiftedByDate = Object.fromEntries(shiftedWin.days.map((d) => [d.date, d]));
  for (const date of ["2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25"]) {
    assert.deepEqual(shiftedByDate[date], byDate[date]);
  }
});

test("heatmapYears lists years descending from today to earliest OpenQuiz year only", async () => {
  const { heatmapYears } = await loadCalendar();
  const history = loadRealHistory();

  assert.deepEqual(heatmapYears(history, "2026-12-20"), [2026]);
  assert.deepEqual(heatmapYears(history, "2027-01-05"), [2027, 2026]);
  assert.deepEqual(heatmapYears(history, "2028-03-01"), [2028, 2027, 2026]);
  assert.deepEqual(heatmapYears({}, "2026-12-20"), [2026]);
  assert.deepEqual(heatmapYears({ "2027-01-02": [30, 10] }, "2026-12-20"), [2026]);
});

test("buildHeatmap renders real snapshot 2026 with accurate studiedDays, 0 vs null tooltips, and Monday-first layout", async () => {
  const { buildHeatmap } = await loadCalendar();
  const history = Object.fromEntries(
    Object.entries(loadRealHistory()).filter(([d]) => d <= "2026-12-20"),
  );
  const levels = buildLevels(history);
  const expectedStudiedDays = Object.entries(history).filter(
    ([d, [, words]]) => d.startsWith("2026-") && typeof words === "number" && words > 0,
  ).length;

  const map2026 = buildHeatmap(2026, history, levels, "2026-12-20");
  assert.ok(expectedStudiedDays >= 65);
  assert.equal(map2026.studiedDays, expectedStudiedDays);
  assert.equal(map2026.cells[0].date, "2026-01-01");
  assert.equal(map2026.cells[map2026.cells.length - 1].date, "2026-12-20");
  // 2026-01-01 is Thursday -> Monday-first row index 3, col 0
  assert.equal(map2026.cells[0].row, 3);
  assert.equal(map2026.cells[0].col, 0);
  assert.equal(map2026.width, map2026.cols * 15 - 3);
  assert.equal(map2026.months.length, 12);
  assert.equal(map2026.months[0].label, "T1");
  assert.equal(map2026.months[0].leftPx, map2026.months[0].col * 15);
  assert.equal(map2026.months[11].label, "T12");
  assert.equal(map2026.months[11].leftPx, map2026.months[11].col * 15);

  const byDate = Object.fromEntries(map2026.cells.map((c) => [c.date, c]));
  // 19/10: words is null -> level 0 for CSS, tooltip 'Chưa ghi nhận'
  assert.equal(byDate["2026-10-19"].words, null);
  assert.equal(byDate["2026-10-19"].level, 0);
  assert.equal(byDate["2026-10-19"].tooltip, "19/10/2026 · Chưa ghi nhận");

  // 28/10: words is 0 -> level 0, tooltip '0 từ'
  assert.equal(byDate["2026-10-28"].words, 0);
  assert.equal(byDate["2026-10-28"].level, 0);
  assert.equal(byDate["2026-10-28"].tooltip, "28/10/2026 · 0 từ");

  // 30/11: words is 104 -> level 4, tooltip '104 từ'
  assert.equal(byDate["2026-11-30"].words, 104);
  assert.equal(byDate["2026-11-30"].level, 4);
  assert.equal(byDate["2026-11-30"].tooltip, "30/11/2026 · 104 từ");

  // Unrecorded day: words is null -> level 0, tooltip 'Chưa ghi nhận'
  assert.equal(byDate["2026-01-01"].words, null);
  assert.equal(byDate["2026-01-01"].level, 0);
  assert.equal(byDate["2026-01-01"].tooltip, "01/01/2026 · Chưa ghi nhận");

  // Past year (when today is in 2027) renders full year 01/01..31/12 (365 days)
  const full2026 = buildHeatmap(2026, history, levels, "2027-01-05");
  assert.equal(full2026.cells.length, 365);
  assert.equal(full2026.cells[full2026.cells.length - 1].date, "2026-12-31");
  assert.equal(full2026.studiedDays, expectedStudiedDays);

  // Current year 2027 on 2027-01-05 renders 5 days only
  const cur2027 = buildHeatmap(2027, history, levels, "2027-01-05");
  assert.equal(cur2027.cells.length, 5);
  assert.equal(cur2027.months.length, 1);
  assert.equal(cur2027.studiedDays, 0);

  // Future year renders empty cells
  const future2027 = buildHeatmap(2027, history, levels, "2026-12-20");
  assert.deepEqual(future2027.cells, []);
  assert.equal(future2027.studiedDays, 0);
});
