"use strict";

const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");

const BUILD_SCRIPT = path.join(__dirname, "build.js");
const REAL_PROFILE_ROOT = path.resolve(__dirname, "..", "..");
const REAL_PRACTICE_ROOT =
  [
    process.env.PRACTICE_ROOT,
    path.resolve(__dirname, "..", "..", "practice-english-daily"),
    path.resolve(__dirname, "..", "..", "..", "IELTS", "Practice-English-Daily"),
  ].find((candidate) => candidate && fs.existsSync(candidate)) || "";

const { build } = require("./build.js");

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

function writeText(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
}

function listFilesRecursive(dir, baseDir = dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(baseDir, full).split(path.sep).join("/");
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full, baseDir));
    } else {
      results.push(rel);
    }
  }
  return results.sort();
}

function makeSampleReadme() {
  return [
    "# Profile",
    "<!-- OPENQUIZ_STATS:START -->",
    "Mastered: 896 words",
    "<!-- OPENQUIZ_STREAK:26 -->",
    "",
    "<!-- VOCAB_RANK:START -->",
    "```text",
    "Trúc Cơ → Kết Đan  ⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣀⣀⣀⣀⣀⣀⣀⣀  74.67%  (896 / 1200 words)",
    "```",
    "<!-- VOCAB_RANK:END -->",
    "",
    "```text",
    "⏱️ English Study Time",
    "",
    "Today        0 mins          0 words",
    "",
    "This Week    0 mins          0 words",
    "",
    "Total        75 hrs 0 mins",
    "```",
    "",
    '<!-- OPENQUIZ_DAYS:{"2026-12-10":[26,53],"2026-12-09":[0,0]} -->',
    "<!-- OPENQUIZ_STATS:END -->",
    "",
  ].join("\n");
}

function makeSampleHistory() {
  return {
    "2026-10-19": [32, null],
    "2026-10-28": [78, 0],
    "2026-11-01": [40, 1],
    "2026-11-02": [45, 25],
    "2026-11-03": [50, 26],
    "2026-11-04": [55, 50],
    "2026-11-05": [60, 51],
    "2026-11-06": [65, 100],
    "2026-11-30": [90, 104],
    "2026-12-10": [26, 53],
  };
}

function makeSampleChartData() {
  return {
    daily_goal_hours: 3,
    max_hours: 5,
    bar_opacity: 0.75,
    longest_streak_days: 71,
    days: [
      { date: "2026-12-13", day: "Sun", minutes: null, words: null },
      { date: "2026-12-14", day: "Mon", minutes: null, words: null },
      { date: "2026-12-15", day: "Tue", minutes: null, words: null },
      { date: "2026-12-16", day: "Wed", minutes: null, words: null },
      { date: "2026-12-17", day: "Thu", minutes: null, words: null },
      { date: "2026-12-18", day: "Fri", minutes: null, words: null },
      { date: "2026-12-19", day: "Sat", minutes: null, words: null },
    ],
  };
}

function createFixtureWorkspace(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "english-grove-build-"));
  t.after(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  const profileRoot = path.join(root, "profile");
  const practiceRoot = path.join(root, "practice");
  const outDir = path.join(root, "out");

  writeText(path.join(profileRoot, "README.md"), makeSampleReadme());
  writeText(
    path.join(profileRoot, "assets", "openquiz-history.json"),
    JSON.stringify(makeSampleHistory(), null, 2),
  );
  writeText(
    path.join(profileRoot, "assets", "english-study-chart", "data.json"),
    JSON.stringify(makeSampleChartData(), null, 2),
  );

  fs.mkdirSync(practiceRoot, { recursive: true });
  git(practiceRoot, ["init", "-b", "master"]);

  writeText(
    path.join(practiceRoot, "Review Listening Test", "Volunteer vacancy.md"),
    "councillor : elected member of a local council\n",
  );
  writeText(
    path.join(practiceRoot, "Reading", "2026-11-15.md"),
    "topic : Manga\n\nblackmail : extortion\n",
  );
  writeText(
    path.join(practiceRoot, "Writing", "daily", "day1.md"),
    "- porter : \n    - the porter carried my bag\n- pass :\n    - monthly bus pass\n",
  );

  // Support / disallowed / audio files that must never appear in build output
  writeText(path.join(practiceRoot, "Review Listening Test", "Revision Note.md"), "note : internal\n");
  writeText(
    path.join(practiceRoot, "Review Reading Test", "IELTS_READING_ANALYSIS_PATTERN.md"),
    "pattern : internal\n",
  );
  writeText(path.join(practiceRoot, "GEMINI.md"), "agent guide\n");
  writeText(path.join(practiceRoot, "Shadowing", "Day1.m4a"), "fake-audio-bytes");
  writeText(path.join(practiceRoot, "Crunchyroll", "Episode1.md"), "word : meaning\n");

  git(practiceRoot, ["add", "-A"]);
  git(practiceRoot, ["commit", "-m", "initial lessons"], {
    GIT_AUTHOR_DATE: "2026-11-30T08:00:00Z",
    GIT_COMMITTER_DATE: "2026-11-30T08:00:00Z",
  });

  // Untracked file must also be excluded
  writeText(path.join(practiceRoot, "Reading", "Untracked.md"), "secret : untracked\n");

  return { root, profileRoot, practiceRoot, outDir };
}

test("build generates index.json, levels, per-lesson markdown files, and leaks no paths or disallowed files", (t) => {
  const { profileRoot, practiceRoot, outDir } = createFixtureWorkspace(t);

  // 2026-12-19T17:00:00Z === 2026-12-20T00:00:00+07:00 (verifies 00, not 24, at midnight)
  build({
    profileRoot,
    practiceRoot,
    outDir,
    now: new Date("2026-12-19T17:00:00Z"),
  });

  const indexPath = path.join(outDir, "data", "index.json");
  assert.equal(fs.existsSync(indexPath), true);

  const indexRaw = fs.readFileSync(indexPath, "utf8");
  const index = JSON.parse(indexRaw);

  assert.equal(index.generatedAt, "2026-12-20T00:00:00+07:00");
  assert.match(index.generatedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+07:00$/);

  assert.deepEqual(index.stats, {
    last7Days: { minutes: null, words: null },
    totalMinutes: 4500,
    mastered: 896,
    rank: { current: "Trúc Cơ", next: "Kết Đan", target: 1200, percent: 74.67 },
    bestStreak: 71,
  });

  assert.deepEqual(index.history, makeSampleHistory());
  assert.deepEqual(index.levels, {
    "2026-10-19": null,
    "2026-10-28": 0,
    "2026-11-01": 1,
    "2026-11-02": 1,
    "2026-11-03": 2,
    "2026-11-04": 2,
    "2026-11-05": 3,
    "2026-11-06": 3,
    "2026-11-30": 4,
    "2026-12-10": 3,
  });

  assert.ok(Array.isArray(index.activity));
  assert.equal(index.activity[0].date, "2026-12-10");
  assert.equal(index.lessons.length, 3);

  for (const lesson of index.lessons) {
    assert.equal(Object.prototype.hasOwnProperty.call(lesson, "markdown"), false);
    assert.equal(lesson.url, `data/lessons/${lesson.id}.json`);
    assert.match(lesson.id, /^[0-9a-f]{64}$/);

    const lessonFile = path.join(outDir, ...lesson.url.split("/"));
    assert.equal(fs.existsSync(lessonFile), true);
    const lessonData = JSON.parse(fs.readFileSync(lessonFile, "utf8"));
    assert.deepEqual(Object.keys(lessonData), ["markdown"]);
    assert.equal(typeof lessonData.markdown, "string");
    assert.ok(lessonData.markdown.trim().length > 0);
  }

  // Output hygiene checks: no machine paths, no .git, no package.json, no support/audio/repo files
  const files = listFilesRecursive(outDir);
  assert.equal(files.length, 4); // data/index.json + 3 lesson files

  const serializedIndex = JSON.stringify(index);
  for (const forbidden of [profileRoot, practiceRoot, outDir, "/home/", "/mnt/"]) {
    assert.equal(serializedIndex.includes(forbidden), false, `index.json leaked path: ${forbidden}`);
  }
  for (const rel of files) {
    assert.equal(rel.includes(".git"), false);
    assert.equal(rel.includes("package.json"), false);
    assert.equal(rel.endsWith(".m4a"), false);
    for (const forbidden of [profileRoot, practiceRoot, "/home/", "/mnt/"]) {
      assert.equal(rel.includes(forbidden), false);
    }
  }

  const titles = new Set(index.lessons.map((l) => l.title));
  assert.equal(titles.has("Revision Note"), false);
  assert.equal(titles.has("IELTS_READING_ANALYSIS_PATTERN"), false);
  assert.equal(titles.has("GEMINI"), false);
  assert.equal(titles.has("Episode1"), false);
  assert.equal(titles.has("Untracked"), false);
});

test("build cleans outDir on rebuild so deleted lessons and stale files disappear", (t) => {
  const { profileRoot, practiceRoot, outDir } = createFixtureWorkspace(t);

  // Pre-seed stale files before first build
  writeText(path.join(outDir, "stale.html"), "<p>old</p>");
  writeText(path.join(outDir, "data", "lessons", "stale-lesson-id.json"), '{"markdown":"old"}');

  build({ profileRoot, practiceRoot, outDir, now: new Date("2026-12-19T17:30:00Z") });
  assert.equal(fs.existsSync(path.join(outDir, "stale.html")), false);
  assert.equal(fs.existsSync(path.join(outDir, "data", "lessons", "stale-lesson-id.json")), false);

  const firstIndex = JSON.parse(fs.readFileSync(path.join(outDir, "data", "index.json"), "utf8"));
  assert.equal(firstIndex.lessons.length, 3);
  const removedLesson = firstIndex.lessons.find((l) => l.title === "2026-11-15");
  assert.ok(removedLesson);

  // Delete one lesson from practice repo and commit
  git(practiceRoot, ["rm", "Reading/2026-11-15.md"]);
  git(practiceRoot, ["commit", "-m", "remove lesson"], {
    GIT_AUTHOR_DATE: "2026-12-01T08:00:00Z",
    GIT_COMMITTER_DATE: "2026-12-01T08:00:00Z",
  });

  build({ profileRoot, practiceRoot, outDir, now: new Date("2026-12-20T01:00:00Z") });

  const secondIndex = JSON.parse(fs.readFileSync(path.join(outDir, "data", "index.json"), "utf8"));
  assert.equal(secondIndex.lessons.length, 2);
  assert.equal(secondIndex.lessons.some((l) => l.id === removedLesson.id), false);
  assert.equal(fs.existsSync(path.join(outDir, ...removedLesson.url.split("/"))), false);
});

test("build copies allowlisted static web assets from english-grove/ and skips unsafe or excluded files", (t) => {
  const { profileRoot, practiceRoot, outDir } = createFixtureWorkspace(t);
  const webDir = path.join(profileRoot, "english-grove");

  // Allowed assets
  writeText(path.join(webDir, "index.html"), "<!doctype html><title>English Grove</title>");
  writeText(path.join(webDir, "styles.css"), "body { margin: 0; }");
  writeText(path.join(webDir, "app.js"), "console.log('app');");
  writeText(path.join(webDir, "calendar.mjs"), "export const ok = true;");
  writeText(path.join(webDir, "vendor", "marked.min.js"), "/* marked */");
  writeText(path.join(webDir, "icons", "leaf.svg"), "<svg></svg>");
  writeText(path.join(webDir, "icons", "thumb.png"), "png-bytes");
  writeText(path.join(webDir, "favicon.ico"), "ico-bytes");
  writeText(path.join(webDir, "fonts", "font.woff2"), "woff2-bytes");

  // Disallowed / excluded files
  writeText(path.join(webDir, "package.json"), '{"name":"english-grove"}');
  writeText(path.join(webDir, "package-lock.json"), '{"lockfileVersion":3}');
  writeText(path.join(webDir, ".DS_Store"), "junk");
  writeText(path.join(webDir, ".env"), "SECRET=123");
  writeText(path.join(webDir, ".git", "HEAD"), "ref: refs/heads/master\n");
  writeText(path.join(webDir, ".hidden", "sneaky.js"), "evil();");
  writeText(path.join(webDir, "app.test.js"), "test();");
  writeText(path.join(webDir, "vendor", "helper.test.mjs"), "test();");
  writeText(path.join(webDir, "README.md"), "# docs");
  writeText(path.join(webDir, "notes.txt"), "private notes");
  writeText(path.join(webDir, "clip.m4a"), "audio");
  fs.symlinkSync(path.join(profileRoot, "README.md"), path.join(webDir, "symlink.js"));

  build({ profileRoot, practiceRoot, outDir, now: new Date("2026-12-19T17:30:00Z") });

  const files = listFilesRecursive(outDir);
  const expectedAssets = [
    "app.js",
    "calendar.mjs",
    "favicon.ico",
    "fonts/font.woff2",
    "icons/leaf.svg",
    "icons/thumb.png",
    "index.html",
    "styles.css",
    "vendor/marked.min.js",
  ];

  for (const rel of expectedAssets) {
    assert.ok(files.includes(rel), `Expected copied asset: ${rel}`);
    assert.equal(
      fs.readFileSync(path.join(outDir, ...rel.split("/")), "utf8"),
      fs.readFileSync(path.join(webDir, ...rel.split("/")), "utf8"),
    );
  }

  for (const forbidden of [
    "package.json",
    "package-lock.json",
    ".DS_Store",
    ".env",
    ".git/HEAD",
    ".hidden/sneaky.js",
    "app.test.js",
    "vendor/helper.test.mjs",
    "README.md",
    "notes.txt",
    "clip.m4a",
    "symlink.js",
  ]) {
    assert.equal(files.includes(forbidden), false, `Forbidden file was copied: ${forbidden}`);
  }
  assert.equal(fs.existsSync(path.join(outDir, ".git")), false);
  assert.equal(fs.existsSync(path.join(outDir, ".hidden")), false);
});

test("build throws and CLI exits non-zero when required inputs are missing or invalid", (t) => {
  const cases = [
    {
      name: "missing README.md",
      mutate: ({ profileRoot }) => fs.rmSync(path.join(profileRoot, "README.md")),
    },
    {
      name: "missing openquiz-history.json",
      mutate: ({ profileRoot }) => fs.rmSync(path.join(profileRoot, "assets", "openquiz-history.json")),
    },
    {
      name: "invalid JSON in openquiz-history.json",
      mutate: ({ profileRoot }) => writeText(path.join(profileRoot, "assets", "openquiz-history.json"), "{bad"),
    },
    {
      name: "missing data.json",
      mutate: ({ profileRoot }) => fs.rmSync(path.join(profileRoot, "assets", "english-study-chart", "data.json")),
    },
    {
      name: "invalid JSON in data.json",
      mutate: ({ profileRoot }) =>
        writeText(path.join(profileRoot, "assets", "english-study-chart", "data.json"), "not-json"),
    },
    {
      name: "missing practiceRoot",
      mutate: ({ practiceRoot }) => fs.rmSync(practiceRoot, { recursive: true, force: true }),
    },
    {
      name: "non-git practiceRoot",
      mutate: ({ practiceRoot }) => fs.rmSync(path.join(practiceRoot, ".git"), { recursive: true, force: true }),
    },
  ];

  for (const testCase of cases) {
    const fixture = createFixtureWorkspace(t);
    testCase.mutate(fixture);

    assert.throws(
      () =>
        build({
          profileRoot: fixture.profileRoot,
          practiceRoot: fixture.practiceRoot,
          outDir: fixture.outDir,
        }),
      Error,
      `Expected build() to throw for: ${testCase.name}`,
    );

    const cli = spawnSync(process.execPath, [BUILD_SCRIPT], {
      encoding: "utf8",
      env: {
        ...process.env,
        PROFILE_ROOT: fixture.profileRoot,
        PRACTICE_ROOT: fixture.practiceRoot,
        OUT_DIR: fixture.outDir,
      },
    });
    assert.notEqual(cli.status, 0, `Expected non-zero CLI exit for: ${testCase.name}`);
    assert.ok(cli.stderr.trim().length > 0, `Expected stderr message for: ${testCase.name}`);
  }
});

test("CLI succeeds with PROFILE_ROOT, PRACTICE_ROOT, and OUT_DIR env vars", (t) => {
  const { profileRoot, practiceRoot, outDir } = createFixtureWorkspace(t);

  const cli = spawnSync(process.execPath, [BUILD_SCRIPT], {
    encoding: "utf8",
    env: {
      ...process.env,
      PROFILE_ROOT: profileRoot,
      PRACTICE_ROOT: practiceRoot,
      OUT_DIR: outDir,
    },
  });

  assert.equal(cli.status, 0, `Expected CLI exit 0, got ${cli.status}: ${cli.stderr}`);
  assert.ok(cli.stdout.trim().length > 0);
  assert.equal(fs.existsSync(path.join(outDir, "data", "index.json")), true);
});

test(
  "smoke test: builds real profile and Practice-English-Daily repos into a temp directory",
  { skip: !fs.existsSync(REAL_PRACTICE_ROOT) },
  (t) => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "english-grove-real-build-"));
    t.after(() => {
      fs.rmSync(outDir, { recursive: true, force: true });
    });

    build({
      profileRoot: REAL_PROFILE_ROOT,
      practiceRoot: REAL_PRACTICE_ROOT,
      outDir,
    });

    const indexPath = path.join(outDir, "data", "index.json");
    const indexRaw = fs.readFileSync(indexPath, "utf8");
    const index = JSON.parse(indexRaw);

    assert.match(index.generatedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+07:00$/);
    assert.ok(index.lessons.length > 0);
    assert.equal(index.levels["2026-10-19"], null);
    assert.equal(index.levels["2026-10-28"], 0);
    assert.equal(index.levels["2026-11-30"], 4);

    for (const forbidden of [REAL_PROFILE_ROOT, REAL_PRACTICE_ROOT, outDir, "/home/", "/mnt/"]) {
      assert.equal(indexRaw.includes(forbidden), false, `Real index.json leaked: ${forbidden}`);
    }

    const files = listFilesRecursive(outDir);
    for (const rel of files) {
      assert.equal(rel.includes(".git"), false);
      assert.equal(rel.includes("package.json"), false);
      assert.equal(rel.endsWith(".m4a"), false);
    }
  },
);
