"use strict";

const fs = require("node:fs");
const path = require("node:path");

const { parseOpenQuiz, wordLevel } = require("./openquiz.js");
const { collectLessons } = require("./lessons.js");

const TIME_ZONE = "Asia/Ho_Chi_Minh";
const ALLOWED_ASSET_EXTENSIONS = new Set([
  ".html",
  ".css",
  ".js",
  ".mjs",
  ".svg",
  ".png",
  ".ico",
  ".woff2",
]);
const EXCLUDED_FILENAMES = new Set(["package.json", "package-lock.json"]);
const TEST_FILE_RE = /\.test\.m?js$/i;

function formatTimestamp(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid `now` date value.");
  }

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}:${values.second}+07:00`;
}

function readRequiredText(filePath, label) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch (error) {
    if (error && error.code === "ENOENT") {
      throw new Error(`Missing required ${label}: ${filePath}`);
    }
    throw new Error(`Unable to access ${label} (${filePath}): ${error.message}`);
  }
  if (!stat.isFile()) {
    throw new Error(`Required ${label} is not a file: ${filePath}`);
  }
  return fs.readFileSync(filePath, "utf8");
}

function readRequiredJson(filePath, label) {
  const raw = readRequiredText(filePath, label);
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid JSON in ${label} (${filePath}): ${error.message}`);
  }
}

function assertDirectoryExists(dirPath, label) {
  let stat;
  try {
    stat = fs.statSync(dirPath);
  } catch (error) {
    if (error && error.code === "ENOENT") {
      throw new Error(`Missing required ${label} directory: ${dirPath}`);
    }
    throw new Error(`Unable to access ${label} directory (${dirPath}): ${error.message}`);
  }
  if (!stat.isDirectory()) {
    throw new Error(`Required ${label} path is not a directory: ${dirPath}`);
  }
}

function isAllowedAssetFile(fileName) {
  const lower = fileName.toLowerCase();
  if (fileName.startsWith(".")) return false;
  if (EXCLUDED_FILENAMES.has(lower)) return false;
  if (TEST_FILE_RE.test(lower)) return false;
  const ext = path.extname(lower);
  return ALLOWED_ASSET_EXTENSIONS.has(ext);
}

function copyStaticAssets(srcDir, destDir) {
  let rootStat;
  try {
    rootStat = fs.lstatSync(srcDir);
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return 0;
    }
    throw error;
  }
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    return 0;
  }

  let copied = 0;

  function walk(currentSrc, currentDest) {
    for (const entry of fs.readdirSync(currentSrc, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      if (entry.isSymbolicLink()) continue;

      const srcPath = path.join(currentSrc, entry.name);
      const destPath = path.join(currentDest, entry.name);

      if (entry.isDirectory()) {
        walk(srcPath, destPath);
      } else if (entry.isFile() && isAllowedAssetFile(entry.name)) {
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.copyFileSync(srcPath, destPath);
        copied += 1;
      }
    }
  }

  walk(srcDir, destDir);
  return copied;
}

function build({ profileRoot, practiceRoot, outDir, now } = {}) {
  if (!profileRoot || typeof profileRoot !== "string") {
    throw new Error("`profileRoot` is required.");
  }
  if (!practiceRoot || typeof practiceRoot !== "string") {
    throw new Error("`practiceRoot` is required.");
  }
  if (!outDir || typeof outDir !== "string") {
    throw new Error("`outDir` is required.");
  }

  const resolvedProfileRoot = path.resolve(profileRoot);
  const resolvedPracticeRoot = path.resolve(practiceRoot);
  const resolvedOutDir = path.resolve(outDir);

  const generatedAt = formatTimestamp(now);

  assertDirectoryExists(resolvedProfileRoot, "profileRoot");
  assertDirectoryExists(resolvedPracticeRoot, "practiceRoot");

  const readme = readRequiredText(path.join(resolvedProfileRoot, "README.md"), "README.md");
  const rawHistory = readRequiredJson(
    path.join(resolvedProfileRoot, "assets", "openquiz-history.json"),
    "assets/openquiz-history.json",
  );
  const chartData = readRequiredJson(
    path.join(resolvedProfileRoot, "assets", "english-study-chart", "data.json"),
    "assets/english-study-chart/data.json",
  );

  const { stats, history, activity } = parseOpenQuiz(readme, rawHistory, chartData);

  const levels = {};
  for (const [date, [, words]] of Object.entries(history)) {
    levels[date] = wordLevel(words);
  }

  const lessons = collectLessons(resolvedPracticeRoot);

  const indexLessons = lessons.map(({ id, date, category, type, title, topic, count }) => ({
    id,
    date,
    category,
    type,
    title,
    topic,
    count,
    url: `data/lessons/${id}.json`,
  }));

  const index = {
    generatedAt,
    stats,
    history,
    levels,
    activity,
    lessons: indexLessons,
  };

  fs.rmSync(resolvedOutDir, { recursive: true, force: true });

  const dataDir = path.join(resolvedOutDir, "data");
  const lessonsDir = path.join(dataDir, "lessons");
  fs.mkdirSync(lessonsDir, { recursive: true });

  fs.writeFileSync(path.join(dataDir, "index.json"), `${JSON.stringify(index, null, 2)}\n`, "utf8");

  for (const lesson of lessons) {
    fs.writeFileSync(
      path.join(lessonsDir, `${lesson.id}.json`),
      `${JSON.stringify({ markdown: lesson.markdown }, null, 2)}\n`,
      "utf8",
    );
  }

  const assetCount = copyStaticAssets(path.join(resolvedProfileRoot, "english-grove"), resolvedOutDir);

  return {
    generatedAt,
    lessonCount: lessons.length,
    assetCount,
    index,
  };
}

if (require.main === module) {
  try {
    const profileRoot = path.resolve(process.env.PROFILE_ROOT || path.resolve(__dirname, "../.."));
    const practiceRoot = path.resolve(process.env.PRACTICE_ROOT || path.join(profileRoot, "practice-english-daily"));
    const outDir = path.resolve(process.env.OUT_DIR || path.join(profileRoot, "_site"));

    const result = build({ profileRoot, practiceRoot, outDir });
    console.log(
      `Built English Grove (${result.generatedAt}): ${result.lessonCount} lessons, ${result.assetCount} static assets -> ${outDir}`,
    );
  } catch (error) {
    console.error(`English Grove build failed: ${error && error.message ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

module.exports = { build, formatTimestamp };
