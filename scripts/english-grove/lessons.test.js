"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const {
  collectLessons,
  countLessonItems,
  lessonId,
  isValidIsoDate,
} = require("./lessons.js");

const REAL_PRACTICE_ROOT =
  [
    process.env.PRACTICE_ROOT,
    path.resolve(__dirname, "..", "..", "practice-english-daily"),
    path.resolve(__dirname, "..", "..", "..", "IELTS", "Practice-English-Daily"),
  ].find((candidate) => candidate && fs.existsSync(candidate)) || "";

function git(cwd, args, env = {}) {
  return execFileSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test User",
      GIT_AUTHOR_EMAIL: "test@example.com",
      GIT_COMMITTER_NAME: "Test User",
      GIT_COMMITTER_EMAIL: "test@example.com",
      ...env,
    },
  });
}

function initTempRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "english-grove-lessons-"));
  git(dir, ["init", "-b", "master"]);
  return dir;
}

function writeRepoFile(root, relPath, content) {
  const fullPath = path.join(root, ...relPath.split("/"));
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, "utf8");
  return fullPath;
}

function commitAll(root, message, isoTimestamp) {
  git(root, ["add", "-A"]);
  git(root, ["commit", "-m", message], {
    GIT_AUTHOR_DATE: isoTimestamp,
    GIT_COMMITTER_DATE: isoTimestamp,
  });
}

function sha256(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

test("collectLessons handles duplicate basenames, leading/trailing spaces, renames, exclusions, dates, counting, and sorting", (t) => {
  const repo = initTempRepo();
  t.after(() => {
    fs.rmSync(repo, { recursive: true, force: true });
  });

  // Commit 1: Original files including one that will later be renamed, plus timezone boundary commit
  const day1Markdown = [
    "",
    "- porter : ",
    "    - the station porter helped me carry my heavy suitcases to the platform ",
    "",
    "- have a cheerful desposition :",
    "    - Even during stressfull days at work , I has a cheerful disposition",
    "",
    "- incline forward :",
    "    - I incline forward to quite places when I need to study ",
    "",
    "- pass : ",
    "    - I use my monthly bus pass to commute to work every day",
    "",
    "- make someone lose composure : ",
    "    - The difficult question made me lose my composure during the interview",
    "",
    "- out of sight , out of mind :",
    "    - I put my phone in another room so it's out of sight and out of mind",
    "",
    "- get that far :",
    "    - I nevery thought I would get that far in my carrer",
    "",
  ].join("\n");

  writeRepoFile(repo, "Reading/Original Name.md", "topic : Science\n\nalpha : first letter\nbeta = second letter\n");
  writeRepoFile(repo, "Writing/daily/day1.md", day1Markdown);
  // Commit at 2026-11-29T18:00:00Z => 2026-11-30 01:00:00+07:00 in Asia/Ho_Chi_Minh
  commitAll(repo, "initial commit", "2026-11-29T18:00:00Z");

  // Commit 2: Rename Reading/Original Name.md -> Reading/Renamed Article.md
  git(repo, ["mv", "Reading/Original Name.md", "Reading/Renamed Article.md"]);
  commitAll(repo, "rename article", "2026-12-05T10:00:00Z");

  // Commit 3: Edit renamed file later (date must still remain original add date 2026-11-30)
  writeRepoFile(
    repo,
    "Reading/Renamed Article.md",
    "topic : Science\n\nalpha : first letter\nbeta = second letter\ngamma : third letter\n"
  );
  commitAll(repo, "edit renamed article", "2026-12-10T10:00:00Z");

  // Commit 4: Remaining cases
  // Same basename in two different allowed directories
  writeRepoFile(repo, "Review Reading Test/Shared Title.md", "amass : accumulate\n");
  writeRepoFile(repo, "Review Listening Test/Shared Title.md", "councillor : council member\n");

  // Two files differing only by leading/trailing whitespace in filename
  writeRepoFile(
    repo,
    "Watching Daily/ Can we boost the immune system?.md",
    "topic : Immune System\n\nvariant A : leading space file\n"
  );
  writeRepoFile(
    repo,
    "Watching Daily/Can we boost the immune system?.md",
    "topic : Immune System\n\nvariant B : no leading space file\nextra : second entry\n"
  );

  // Date precedence: frontmatter date beats filename date and git date
  writeRepoFile(
    repo,
    "Reading/2026-11-10.md",
    "---\ndate: 2026-11-05\ntopic: \"Frontmatter Topic\"\n---\n\nword1 : meaning1\nword2 : meaning2\n"
  );

  // Date precedence: inline date beats filename date and git date
  writeRepoFile(
    repo,
    "Reading/2026-11-15.md",
    "\ndate : 2026-11-08\ntopic : Manga \n\nblackmail : extortion\n"
  );

  // Invalid calendar date in metadata falls back to filename date
  writeRepoFile(
    repo,
    "Reading/2026-11-12.md",
    "---\ndate: 2026-02-30\n---\n\nfallback : valid filename date\n"
  );

  // Exam answer sheet with Test_Exam_DD-MM-YYYY.md date
  writeRepoFile(
    repo,
    "Review Listening Test/Test_Exam_20-11-2026.md",
    "p1\n1 - B -> A\n2 - C\n12 : 4 hours\n13 = 280km\np2 ;\n14 : north\n"
  );

  // Writing Task 1 and Task 2 (count must be null even with : and =)
  writeRepoFile(
    repo,
    "Writing/Task1/Line Graph.md",
    "The chart illustrates: a sharp rise.\nNote: A = B.\n"
  );
  writeRepoFile(
    repo,
    "Writing/Task2/AI Essay.md",
    "Some argue that AI replaces jobs.\n- old => new\n- fix : better wording\n"
  );

  // Excluded files: empty/whitespace, support/guide/template, disallowed folders, symlink
  writeRepoFile(repo, "Reading/Empty.md", "");
  writeRepoFile(repo, "Reading/WhitespaceOnly.md", "   \n\t\n  ");
  writeRepoFile(repo, "Review Listening Test/Revision Note.md", "glance : look quickly\n");
  writeRepoFile(repo, "Review Reading Test/IELTS_READING_ANALYSIS_PATTERN.md", "pattern : guide\n");
  writeRepoFile(repo, "Reading/Study Guide.md", "tip : read daily\n");
  writeRepoFile(repo, "Writing/Task2/Essay Template.md", "intro : hook\n");
  writeRepoFile(repo, "Crunchyroll/Love is war.md", "chika : dance\n");
  writeRepoFile(repo, "Vocab/2026-11-20.md", "vocab : word\n");
  writeRepoFile(repo, "Vocab/CreateQuiz.md", "quiz : test\n");
  writeRepoFile(repo, "Shadowing/Day1.md", "shadow : repeat\n");
  writeRepoFile(repo, "GEMINI.md", "instructions : here\n");
  writeRepoFile(repo, "README.md", "readme : text\n");

  const symlinkPath = path.join(repo, "Reading", "SymlinkLesson.md");
  fs.symlinkSync(path.join(repo, "Reading", "Renamed Article.md"), symlinkPath);

  commitAll(repo, "add test fixtures", "2026-12-01T08:00:00Z");

  // Untracked file (must be excluded)
  writeRepoFile(repo, "Reading/Untracked.md", "untracked : should not appear\n");

  const lessons = collectLessons(repo);
  const byId = new Map(lessons.map((l) => [l.id, l]));

  // Verify exact expected set (12 valid lessons, all excluded files omitted)
  assert.equal(lessons.length, 12);
  for (const excludedPath of [
    "Reading/Empty.md",
    "Reading/WhitespaceOnly.md",
    "Review Listening Test/Revision Note.md",
    "Review Reading Test/IELTS_READING_ANALYSIS_PATTERN.md",
    "Reading/Study Guide.md",
    "Writing/Task2/Essay Template.md",
    "Crunchyroll/Love is war.md",
    "Vocab/2026-11-20.md",
    "Vocab/CreateQuiz.md",
    "Shadowing/Day1.md",
    "GEMINI.md",
    "README.md",
    "Reading/SymlinkLesson.md",
    "Reading/Untracked.md",
  ]) {
    assert.equal(byId.has(sha256(excludedPath)), false, `Expected excluded file to be omitted: ${excludedPath}`);
  }

  // 1. Same basename in different folders -> distinct SHA-256 IDs, both kept
  const readingSharedId = sha256("Review Reading Test/Shared Title.md");
  const listeningSharedId = sha256("Review Listening Test/Shared Title.md");
  assert.notEqual(readingSharedId, listeningSharedId);
  assert.equal(readingSharedId.length, 64);
  assert.equal(byId.get(readingSharedId)?.category, "IELTS");
  assert.equal(byId.get(readingSharedId)?.type, "Reading");
  assert.equal(byId.get(listeningSharedId)?.category, "IELTS");
  assert.equal(byId.get(listeningSharedId)?.type, "Listening");

  // 2. Leading space vs no leading space -> distinct IDs, both kept, titles trimmed, content intact
  const spacedId = sha256("Watching Daily/ Can we boost the immune system?.md");
  const plainId = sha256("Watching Daily/Can we boost the immune system?.md");
  assert.notEqual(spacedId, plainId);
  assert.equal(byId.get(spacedId)?.title, "Can we boost the immune system?");
  assert.equal(byId.get(spacedId)?.count, 1);
  assert.match(byId.get(spacedId)?.markdown, /variant A/);
  assert.equal(byId.get(plainId)?.title, "Can we boost the immune system?");
  assert.equal(byId.get(plainId)?.count, 2);
  assert.match(byId.get(plainId)?.markdown, /variant B/);

  // 3. Renamed file keeps original add date (2026-11-29T18:00:00Z -> 2026-11-30 Asia/Ho_Chi_Minh)
  const renamedId = sha256("Reading/Renamed Article.md");
  assert.equal(byId.get(renamedId)?.date, "2026-11-30");
  assert.equal(byId.get(renamedId)?.topic, "Science");
  assert.equal(byId.get(renamedId)?.count, 3);

  // 4. Writing/daily/day1.md has count 7 and verbatim markdown
  const day1Id = sha256("Writing/daily/day1.md");
  assert.equal(byId.get(day1Id)?.category, "Writing");
  assert.equal(byId.get(day1Id)?.type, "Daily");
  assert.equal(byId.get(day1Id)?.date, "2026-11-30");
  assert.equal(byId.get(day1Id)?.count, 7);
  assert.equal(byId.get(day1Id)?.markdown, day1Markdown);

  // 5. Date precedence & topic extraction
  const fmId = sha256("Reading/2026-11-10.md");
  assert.equal(byId.get(fmId)?.date, "2026-11-05");
  assert.equal(byId.get(fmId)?.topic, "Frontmatter Topic");
  assert.equal(byId.get(fmId)?.count, 2);

  const inlineId = sha256("Reading/2026-11-15.md");
  assert.equal(byId.get(inlineId)?.date, "2026-11-08");
  assert.equal(byId.get(inlineId)?.topic, "Manga");
  assert.equal(byId.get(inlineId)?.count, 1);

  const invalidMetaDateId = sha256("Reading/2026-11-12.md");
  assert.equal(byId.get(invalidMetaDateId)?.date, "2026-11-12");
  assert.equal(byId.get(invalidMetaDateId)?.topic, null);
  assert.equal(byId.get(invalidMetaDateId)?.count, 1);

  // 6. Test_Exam_DD-MM-YYYY date & exam answer sheet count: null
  const examId = sha256("Review Listening Test/Test_Exam_20-11-2026.md");
  assert.equal(byId.get(examId)?.date, "2026-11-20");
  assert.equal(byId.get(examId)?.count, null);

  // 7. Writing Task 1 & Task 2 have count: null
  const task1Id = sha256("Writing/Task1/Line Graph.md");
  const task2Id = sha256("Writing/Task2/AI Essay.md");
  assert.equal(byId.get(task1Id)?.category, "Writing");
  assert.equal(byId.get(task1Id)?.type, "Task 1");
  assert.equal(byId.get(task1Id)?.count, null);
  assert.equal(byId.get(task2Id)?.category, "Writing");
  assert.equal(byId.get(task2Id)?.type, "Task 2");
  assert.equal(byId.get(task2Id)?.count, null);

  // 8. Verify sorting: newest date descending, then title ascending, then id ascending
  for (let i = 1; i < lessons.length; i += 1) {
    const prev = lessons[i - 1];
    const curr = lessons[i];
    if (prev.date !== curr.date) {
      assert.ok(prev.date > curr.date, `Expected ${prev.date} > ${curr.date}`);
    } else if (prev.title !== curr.title) {
      assert.ok(prev.title.localeCompare(curr.title, "en") <= 0, `Expected ${prev.title} <= ${curr.title}`);
    } else {
      assert.ok(prev.id < curr.id, `Expected ${prev.id} < ${curr.id}`);
    }
  }
});

test("collectLessons throws when date cannot be determined from metadata, filename, or git history", (t) => {
  const repo = initTempRepo();
  t.after(() => {
    fs.rmSync(repo, { recursive: true, force: true });
  });

  // Staged but uncommitted file with no date metadata and no date in filename
  writeRepoFile(repo, "Reading/No Date Lesson.md", "word : definition\n");
  git(repo, ["add", "Reading/No Date Lesson.md"]);

  assert.throws(() => collectLessons(repo), /date/i);
});

test("helper functions validate dates, IDs, and item counts accurately", () => {
  assert.equal(isValidIsoDate("2026-11-20"), true);
  assert.equal(isValidIsoDate("2028-02-29"), true);
  assert.equal(isValidIsoDate("2026-02-29"), false);
  assert.equal(isValidIsoDate("2026-02-30"), false);
  assert.equal(isValidIsoDate("2026-13-01"), false);
  assert.equal(isValidIsoDate("20-11-2026"), false);

  assert.equal(lessonId("Reading/Test.md"), sha256("Reading/Test.md"));

  assert.equal(
    countLessonItems("p1\n1 - B -> A\n12 : 4 hours\n13 = 280km\np2 ;\n", "IELTS", "Listening"),
    null
  );
  assert.equal(
    countLessonItems("Q1 : Programming University\nQ2 : Car Sale\nQ8 : B\n", "IELTS", "Listening"),
    null
  );
  assert.equal(
    countLessonItems("topic : Manga\n\nword : meaning\n    - nested : example\n# Heading : ignored\n", "Daily Reading", "Reading"),
    1
  );
  assert.equal(
    countLessonItems("Essay body: with colon\nfix => better\n", "Writing", "Task 2"),
    null
  );
});

test("smoke test against real Practice-English-Daily repository", { skip: !fs.existsSync(REAL_PRACTICE_ROOT) }, () => {
  const lessons = collectLessons(REAL_PRACTICE_ROOT);
  assert.ok(lessons.length > 0, "Expected lessons from real Practice-English-Daily repo");

  const allowedCategories = new Set(["IELTS", "Daily Reading", "Daily Watching", "Writing"]);
  for (const lesson of lessons) {
    assert.match(lesson.id, /^[0-9a-f]{64}$/);
    assert.equal(isValidIsoDate(lesson.date), true, `Invalid date for ${lesson.title}: ${lesson.date}`);
    assert.ok(allowedCategories.has(lesson.category), `Unexpected category: ${lesson.category}`);
    assert.ok(lesson.title.length > 0 && lesson.title === lesson.title.trim());
    assert.ok(lesson.count === null || (Number.isInteger(lesson.count) && lesson.count >= 1));
    assert.ok(lesson.markdown.trim().length > 0);
  }

  // No excluded support files or out-of-scope folders
  const titles = new Set(lessons.map((l) => l.title));
  assert.equal(titles.has("Revision Note"), false);
  assert.equal(titles.has("IELTS_READING_ANALYSIS_PATTERN"), false);
  assert.equal(titles.has("CreateQuiz"), false);
  assert.equal(titles.has("CreateQuiz_v2"), false);
  assert.equal(titles.has("GEMINI"), false);
  assert.equal(lessons.some((l) => l.id === sha256("Crunchyroll/Love is war.md")), false);
  assert.equal(lessons.some((l) => l.id === sha256("Vocab/2026-05-10.md")), false);
  assert.equal(lessons.some((l) => l.id === sha256("Shadowing/Day1.m4a")), false);

  // Specific lesson assertions
  const day1 = lessons.find((l) => l.id === sha256("Writing/daily/day1.md"));
  assert.ok(day1, "Expected Writing/daily/day1.md");
  assert.equal(day1.count, 7);

  const davies = lessons.find((l) => l.id === sha256("Review Reading Test/The Davies Sister.md"));
  assert.ok(davies, "Expected Review Reading Test/The Davies Sister.md");
  assert.equal(davies.count, 7);

  const villainess = lessons.find((l) => l.id === sha256("Reading/The Villainess Who Came to Marry-C10.md"));
  assert.ok(villainess, "Expected Reading/The Villainess Who Came to Marry-C10.md");
  assert.equal(villainess.topic, "Manga");
  assert.equal(villainess.count, 3);

  const generations = lessons.find((l) => l.id === sha256("Watching Daily/ Learning from different generations .md"));
  assert.ok(generations, "Expected Watching Daily/ Learning from different generations .md");
  assert.equal(generations.title, "Learning from different generations");
  assert.equal(generations.topic, "Generations");
  assert.equal(generations.count, 5);

  // Both immune system files (with and without leading space) must be present with distinct IDs
  const immuneSpaced = lessons.find((l) => l.id === sha256("Watching Daily/ Can we boost the immune system?.md"));
  const immunePlain = lessons.find((l) => l.id === sha256("Watching Daily/Can we boost the immune system?.md"));
  assert.ok(immuneSpaced && immunePlain, "Expected both immune system variants");
  assert.notEqual(immuneSpaced.id, immunePlain.id);
  assert.equal(immuneSpaced.title, "Can we boost the immune system?");
  assert.equal(immunePlain.title, "Can we boost the immune system?");
});
