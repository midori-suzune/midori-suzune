#!/usr/bin/env node

const fs = require("node:fs/promises");
const path = require("node:path");

const START_TAG = "<!-- OPENQUIZ_STATS:START -->";
const END_TAG = "<!-- OPENQUIZ_STATS:END -->";

function isMondayInVietnam(date = new Date()) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Ho_Chi_Minh",
    weekday: "short",
  }).format(date) === "Mon";
}

function resetOpenQuizStats(readme, isMonday) {
  const start = readme.indexOf(START_TAG);
  const end = readme.indexOf(END_TAG, start + START_TAG.length);
  if (start === -1 || end === -1) {
    throw new Error("Missing OPENQUIZ_STATS markers in README.");
  }

  const section = readme.slice(start + START_TAG.length, end);
  const studyBlock = /```text\r?\n⏱️ English Study Time\r?\n[\s\S]*?\r?\n```/;
  if (!studyBlock.test(section)) {
    throw new Error("Missing English Study Time block in README.");
  }

  const updatedSection = section.replace(studyBlock, (block) => {
    const todayLine = /^([ \t]*Today[ \t]+)[^\r\n]+$/m;
    const weekLine = /^([ \t]*This Week[ \t]+)[^\r\n]+$/m;
    if (!todayLine.test(block) || !weekLine.test(block)) {
      throw new Error("Missing Today or This Week in English Study Time block.");
    }

    const resetToday = block.replace(todayLine, (_, prefix) => `${prefix}${"0 mins".padEnd(12)}    0 words`);
    return isMonday ? resetToday.replace(weekLine, (_, prefix) => `${prefix}${"0 mins".padEnd(12)}    0 words`) : resetToday;
  });

  return readme.slice(0, start + START_TAG.length) + updatedSection + readme.slice(end);
}

function resetStaleOpenQuizStats(readme, now = new Date()) {
  const start = readme.indexOf(START_TAG);
  const end = readme.indexOf(END_TAG, start + START_TAG.length);
  if (start === -1 || end === -1) {
    throw new Error("Missing OPENQUIZ_STATS markers in README.");
  }
  const section = readme.slice(start + START_TAG.length, end);
  const activity = section.split("📅 OpenQuiz Activity")[1];
  if (!activity) {
    throw new Error("Missing OpenQuiz Activity table in README.");
  }
  const dates = [...activity.matchAll(/^[ \t]*(\S+)[ \t]+(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)[ \t]+/gm)].map((row) => {
    const match = row[1].match(/^(\d{2})\.(\d{2})\.(\d{2})$/);
    if (!match) {
      throw new Error("Invalid OpenQuiz activity date.");
    }
    const key = `20${match[1]}-${match[2]}-${match[3]}`;
    const parsed = new Date(`${key}T00:00:00Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== key) {
      throw new Error("Invalid OpenQuiz activity date.");
    }
    return key;
  });
  if (!dates.length) {
    throw new Error("Missing OpenQuiz activity dates.");
  }
  const latest = dates.sort().at(-1);
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  if (latest >= today) {
    return readme;
  }
  const weekStart = new Date(`${today}T00:00:00Z`);
  weekStart.setUTCDate(weekStart.getUTCDate() - (weekStart.getUTCDay() + 6) % 7);
  return resetOpenQuizStats(readme, latest < weekStart.toISOString().slice(0, 10));
}

async function main() {
  const readmePath = path.resolve(process.env.README_PATH || path.join(__dirname, "..", "README.md"));
  const readme = await fs.readFile(readmePath, "utf8");
  const updated = resetStaleOpenQuizStats(readme);
  if (updated === readme) {
    console.log("OpenQuiz study time is already reset.");
    return;
  }

  await fs.writeFile(readmePath, updated);
  console.log("Reset stale OpenQuiz Today (and This Week if the snapshot predates this week).");
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { isMondayInVietnam, resetOpenQuizStats, resetStaleOpenQuizStats };
