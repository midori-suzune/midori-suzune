"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const TIME_ZONE = "Asia/Ho_Chi_Minh";
const GIT_MAX_BUFFER = 16 * 1024 * 1024;

const ALLOWED_DIRECTORIES = [
  { prefix: "Review Listening Test/", category: "IELTS", type: "Listening" },
  { prefix: "Review Reading Test/", category: "IELTS", type: "Reading" },
  { prefix: "Reading/", category: "Daily Reading", type: "Reading" },
  { prefix: "Watching Daily/", category: "Daily Watching", type: "Watching" },
  { prefix: "Writing/daily/", category: "Writing", type: "Daily" },
  { prefix: "Writing/Task1/", category: "Writing", type: "Task 1" },
  { prefix: "Writing/Task2/", category: "Writing", type: "Task 2" },
];

const SUPPORT_BASENAMES = new Set([
  "revision note.md",
  "ielts_reading_analysis_pattern.md",
  "createquiz.md",
  "createquiz_v2.md",
  "gemini.md",
  "readme.md",
]);

const FRONTMATTER_RE = /^(?:\uFEFF)?---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*(?:\r?\n|$))/;
const METADATA_LINE_RE = /^\s*(date|topic)\s*:\s*(.*)$/i;
const NUMBERED_ANSWER_RE = /^(?:q\s*)?\d+\s*[:=.\-)]/i;
const SECTION_HEADER_RE = /^(?:part|section|passage|p)\s*\d+\s*[:=]\s*$/i;

function lessonId(relPath) {
  return crypto.createHash("sha256").update(relPath, "utf8").digest("hex");
}

function isValidIsoDate(value) {
  if (typeof value !== "string") return false;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function dateFromTimestamp(timestamp) {
  const num = Number(timestamp);
  if (!Number.isFinite(num)) return null;
  const date = new Date(num * 1000);
  if (Number.isNaN(date.getTime())) return null;

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const iso = `${values.year}-${values.month}-${values.day}`;
  return isValidIsoDate(iso) ? iso : null;
}

function stripSurroundingQuotes(value) {
  const trimmed = String(value || "").trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function splitFrontmatter(markdown) {
  const match = markdown.match(FRONTMATTER_RE);
  if (!match) {
    return { frontmatter: "", body: markdown.replace(/^\uFEFF/, "") };
  }
  return {
    frontmatter: match[1],
    body: markdown.slice(match[0].length),
  };
}

function extractMetadata(markdown) {
  const { frontmatter, body } = splitFrontmatter(markdown);
  const result = { date: null, topic: null };

  if (frontmatter) {
    for (const line of frontmatter.split(/\r?\n/)) {
      const match = line.match(METADATA_LINE_RE);
      if (!match) continue;
      const key = match[1].toLowerCase();
      const val = stripSurroundingQuotes(match[2]);
      if (val && result[key] === null) {
        result[key] = val;
      }
    }
  }

  for (const line of body.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const match = line.match(METADATA_LINE_RE);
    if (!match) break;
    const key = match[1].toLowerCase();
    const val = stripSurroundingQuotes(match[2]);
    if (val && result[key] === null) {
      result[key] = val;
    }
  }

  return result;
}

function extractDateFromFilename(title) {
  if (isValidIsoDate(title)) {
    return title;
  }
  const examMatch = title.match(/^Test_Exam_(\d{2})-(\d{2})-(\d{4})$/i);
  if (examMatch) {
    const iso = `${examMatch[3]}-${examMatch[2]}-${examMatch[1]}`;
    if (isValidIsoDate(iso)) {
      return iso;
    }
  }
  return null;
}

function runGitLogTimestamps(root, args) {
  const output = execFileSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    maxBuffer: GIT_MAX_BUFFER,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => Number(line))
    .filter((ts) => Number.isFinite(ts) && ts > 0);
}

function gitEarliestAddTimestamp(root, relPath) {
  const added = runGitLogTimestamps(root, [
    "log",
    "--follow",
    "--diff-filter=A",
    "--format=%ct",
    "--",
    relPath,
  ]);
  if (added.length > 0) {
    return Math.min(...added);
  }

  const all = runGitLogTimestamps(root, [
    "log",
    "--follow",
    "--format=%ct",
    "--",
    relPath,
  ]);
  if (all.length > 0) {
    return Math.min(...all);
  }

  return null;
}

function extractDate(markdown, relPath, root, metadata = extractMetadata(markdown)) {
  if (metadata.date && isValidIsoDate(metadata.date)) {
    return metadata.date;
  }

  const title = path.posix.basename(relPath).replace(/\.md$/i, "").trim();
  const filenameDate = extractDateFromFilename(title);
  if (filenameDate) {
    return filenameDate;
  }

  if (root) {
    const timestamp = gitEarliestAddTimestamp(root, relPath);
    if (timestamp !== null) {
      const gitDate = dateFromTimestamp(timestamp);
      if (gitDate) {
        return gitDate;
      }
    }
  }

  throw new Error(`Unable to determine valid date for lesson: ${relPath}`);
}

function matchAllowedDirectory(relPath) {
  for (const entry of ALLOWED_DIRECTORIES) {
    if (relPath.startsWith(entry.prefix)) {
      return entry;
    }
  }
  return null;
}

function isSupportFile(relPath) {
  const base = path.posix.basename(relPath).trim();
  const lower = base.toLowerCase();
  if (SUPPORT_BASENAMES.has(lower)) return true;
  if (/template|guide|pattern/i.test(base)) return true;
  if (/^revision\s+note\b/i.test(base)) return true;
  return false;
}

function countLessonItems(markdown, category, type) {
  if (category === "Writing" && (type === "Task 1" || type === "Task 2")) {
    return null;
  }

  const { body } = splitFrontmatter(markdown);
  const lines = body.split(/\r?\n/);

  if (category === "Writing" && type === "Daily") {
    let count = 0;
    for (const rawLine of lines) {
      if (/^[ \t]+/.test(rawLine)) continue;
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith("#") || METADATA_LINE_RE.test(trimmed)) {
        continue;
      }
      count += 1;
    }
    return count > 0 ? count : null;
  }

  let vocabCount = 0;
  let numberedAnswerCount = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#") || METADATA_LINE_RE.test(trimmed)) {
      continue;
    }
    if (NUMBERED_ANSWER_RE.test(trimmed)) {
      numberedAnswerCount += 1;
      continue;
    }
    if (/^[ \t]+/.test(rawLine)) {
      continue;
    }
    if (SECTION_HEADER_RE.test(trimmed)) {
      continue;
    }
    const candidate = trimmed.replace(/^[-*+]\s+/, "");
    const sepIndex = candidate.search(/[:=]/);
    if (sepIndex > 0 && candidate.slice(0, sepIndex).trim().length > 0) {
      vocabCount += 1;
    }
  }

  if (numberedAnswerCount >= 2 && numberedAnswerCount >= vocabCount) {
    return null;
  }

  return vocabCount > 0 ? vocabCount : null;
}

function compareLessons(left, right) {
  if (left.date !== right.date) {
    return left.date > right.date ? -1 : 1;
  }
  const titleCmp = left.title.localeCompare(right.title, "en");
  if (titleCmp !== 0) {
    return titleCmp;
  }
  if (left.id !== right.id) {
    return left.id < right.id ? -1 : 1;
  }
  return 0;
}

function collectLessons(root) {
  if (!root || typeof root !== "string") {
    throw new Error("Practice repository root path is required.");
  }

  const rawList = execFileSync("git", ["-C", root, "ls-files", "-z"], {
    encoding: "utf8",
    maxBuffer: GIT_MAX_BUFFER,
    stdio: ["ignore", "pipe", "pipe"],
  });

  const relPaths = rawList.split("\0").filter(Boolean);
  const lessons = [];

  for (const relPath of relPaths) {
    if (!/\.md$/i.test(relPath)) continue;

    const dirInfo = matchAllowedDirectory(relPath);
    if (!dirInfo) continue;

    if (isSupportFile(relPath)) continue;

    const fullPath = path.join(root, ...relPath.split("/"));
    let stat;
    try {
      stat = fs.lstatSync(fullPath);
    } catch (error) {
      if (error && error.code === "ENOENT") continue;
      throw error;
    }
    if (stat.isSymbolicLink() || !stat.isFile()) continue;

    const markdown = fs.readFileSync(fullPath, "utf8");
    if (!markdown.trim()) continue;

    const metadata = extractMetadata(markdown);
    const title = path.posix.basename(relPath).replace(/\.md$/i, "").trim();
    const date = extractDate(markdown, relPath, root, metadata);
    const count = countLessonItems(markdown, dirInfo.category, dirInfo.type);

    lessons.push({
      id: lessonId(relPath),
      date,
      category: dirInfo.category,
      type: dirInfo.type,
      title,
      topic: metadata.topic || null,
      count,
      markdown,
    });
  }

  lessons.sort(compareLessons);
  return lessons;
}

module.exports = {
  ALLOWED_DIRECTORIES,
  collectLessons,
  countLessonItems,
  dateFromTimestamp,
  extractDate,
  extractMetadata,
  isValidIsoDate,
  lessonId,
};
